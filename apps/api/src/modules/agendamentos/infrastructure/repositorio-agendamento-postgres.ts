import { and, asc, count, desc, eq, exists, gt, gte, inArray, lt, ne, sql } from 'drizzle-orm';
import { violaRestricaoDeExclusao } from '../../../infrastructure/erro-postgres.js';
import {
  agendamento,
  agendamentoHistoricoStatus,
  agendamentoItem,
} from '../../../infrastructure/esquema/agendamento.js';
import { registrarAuditoria } from '../../../infrastructure/registro-auditoria.js';
import { registrarEvento } from '../../../infrastructure/registro-eventos.js';
import type { EventoDeAgendamento } from '../../../shared/eventos.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import {
  RepositorioAgendamento,
  type Agendamento,
  type AgendamentoDaLista,
  type AuditoriaAgendamento,
  type Cancelamento,
  type ItemAgendado,
  type LinhaDeAgendamento,
  type NovoAgendamento,
  type OcupacaoDoProfissional,
  type RecorteDeAgendamentos,
} from '../application/portas.js';
import { ConflitoDeHorarioError } from '../domain/erros.js';

const COLUNAS = {
  id: agendamento.id,
  clienteId: agendamento.clienteId,
  profissionalId: agendamento.profissionalId,
  inicio: agendamento.inicio,
  fim: agendamento.fim,
  status: agendamento.status,
  origem: agendamento.origem,
  observacoes: agendamento.observacoes,
  motivoCancelamento: agendamento.motivoCancelamento,
  criadoEm: agendamento.criadoEm,
  atualizadoEm: agendamento.atualizadoEm,
};

const COLUNAS_ITEM = {
  servicoId: agendamentoItem.servicoId,
  nome: agendamentoItem.nome,
  precoCentavos: agendamentoItem.precoCentavos,
  duracaoMinutos: agendamentoItem.duracaoMinutos,
  tempoAdicionalMinutos: agendamentoItem.tempoAdicionalMinutos,
};

/** Filtro explícito além da RLS (ADR 0004). */
function este(barbeariaId: string, id: string) {
  return and(eq(agendamento.tenantId, barbeariaId), eq(agendamento.id, id));
}

/** Nenhum atendimento passa de um dia: limita a varredura do índice por `inicio`. */
const FOLGA_DE_OCUPACAO = 48 * 3_600_000;

/** Itens de cada agendamento, na ordem pedida. */
export async function itensDe(
  tx: TransacaoBanco,
  barbeariaId: string,
  ids: string[],
): Promise<Map<string, ItemAgendado[]>> {
  const porAgendamento = new Map<string, ItemAgendado[]>();
  if (ids.length === 0) return porAgendamento;
  const linhas = await tx
    .select({ agendamentoId: agendamentoItem.agendamentoId, ...COLUNAS_ITEM })
    .from(agendamentoItem)
    .where(
      and(eq(agendamentoItem.tenantId, barbeariaId), inArray(agendamentoItem.agendamentoId, ids)),
    )
    .orderBy(asc(agendamentoItem.posicao));
  for (const { agendamentoId, ...item } of linhas) {
    porAgendamento.set(agendamentoId, [...(porAgendamento.get(agendamentoId) ?? []), item]);
  }
  return porAgendamento;
}

export class RepositorioAgendamentoPostgres extends RepositorioAgendamento {
  async travarChave(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    chave: string,
  ): Promise<void> {
    const alvo = `${barbeariaId}:${contaId}:${chave}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${alvo}, 0))`);
  }

  async buscarPorChave(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    chave: string,
  ): Promise<{ id: string; resumoPedido: string } | undefined> {
    const [linha] = await tx
      .select({ id: agendamento.id, resumoPedido: agendamento.resumoPedido })
      .from(agendamento)
      .where(
        and(
          eq(agendamento.tenantId, barbeariaId),
          eq(agendamento.criadoPorContaId, contaId),
          eq(agendamento.chaveIdempotencia, chave),
        ),
      );
    return linha && { id: linha.id, resumoPedido: linha.resumoPedido! };
  }

  async inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    { itens, mudanca, ...dados }: NovoAgendamento,
  ): Promise<string> {
    let id: string;
    try {
      const [criado] = await tx
        .insert(agendamento)
        .values({ ...dados, tenantId: barbeariaId, atualizadoEm: dados.criadoEm })
        .returning({ id: agendamento.id });
      if (!criado) throw new Error('agendamento_nao_inserido');
      id = criado.id;
    } catch (erro) {
      // Sem `cause`: a mensagem do Drizzle traz os parâmetros, inclusive as observações.
      if (violaRestricaoDeExclusao(erro, 'agendamento_sem_sobreposicao')) {
        throw new ConflitoDeHorarioError();
      }
      throw erro;
    }
    const dono = { tenantId: barbeariaId, agendamentoId: id };
    await tx
      .insert(agendamentoItem)
      .values(itens.map((item, posicao) => ({ ...item, ...dono, posicao })));
    await tx.insert(agendamentoHistoricoStatus).values({ ...mudanca, ...dono });
    return id;
  }

  async buscar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Agendamento | undefined> {
    const [linha] = await tx.select(COLUNAS).from(agendamento).where(este(barbeariaId, id));
    if (!linha) return undefined;
    const itens = (await itensDe(tx, barbeariaId, [id])).get(id) ?? [];
    const historico = await tx
      .select({
        statusAnterior: agendamentoHistoricoStatus.statusAnterior,
        statusNovo: agendamentoHistoricoStatus.statusNovo,
        atorContaId: agendamentoHistoricoStatus.atorContaId,
        atorPapel: agendamentoHistoricoStatus.atorPapel,
        ocorridoEm: agendamentoHistoricoStatus.ocorridoEm,
      })
      .from(agendamentoHistoricoStatus)
      .where(
        and(
          eq(agendamentoHistoricoStatus.tenantId, barbeariaId),
          eq(agendamentoHistoricoStatus.agendamentoId, id),
        ),
      )
      .orderBy(asc(agendamentoHistoricoStatus.ocorridoEm), asc(agendamentoHistoricoStatus.id));
    return { ...linha, itens, historico };
  }

  async travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<LinhaDeAgendamento | undefined> {
    const [linha] = await tx
      .select(COLUNAS)
      .from(agendamento)
      .where(este(barbeariaId, id))
      .for('no key update');
    return linha;
  }

  async cancelar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    { motivo, mudanca }: Cancelamento,
  ): Promise<void> {
    await tx
      .update(agendamento)
      .set({ status: 'cancelado', motivoCancelamento: motivo, atualizadoEm: mudanca.ocorridoEm })
      .where(este(barbeariaId, id));
    await tx
      .insert(agendamentoHistoricoStatus)
      .values({ ...mudanca, tenantId: barbeariaId, agendamentoId: id });
  }

  async listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    recorte: RecorteDeAgendamentos,
  ): Promise<{ itens: AgendamentoDaLista[]; total: number }> {
    const { pagina, tamanho, direcao, inicioDe, inicioAntesDe, servicoId, status, escopo } =
      recorte;
    const doProfissional = (id: string | undefined) =>
      id === undefined ? undefined : eq(agendamento.profissionalId, id);
    const doCliente = (id: string | undefined) =>
      id === undefined ? undefined : eq(agendamento.clienteId, id);
    const filtro = and(
      eq(agendamento.tenantId, barbeariaId),
      doProfissional(escopo.profissionalId),
      doCliente(escopo.clienteId),
      doProfissional(recorte.profissionalId),
      doCliente(recorte.clienteId),
      inicioDe && gte(agendamento.inicio, inicioDe),
      inicioAntesDe && lt(agendamento.inicio, inicioAntesDe),
      status && inArray(agendamento.status, status),
      servicoId === undefined
        ? undefined
        : exists(
            tx
              .select({ um: sql`1` })
              .from(agendamentoItem)
              .where(
                and(
                  eq(agendamentoItem.tenantId, barbeariaId),
                  eq(agendamentoItem.agendamentoId, agendamento.id),
                  eq(agendamentoItem.servicoId, servicoId),
                ),
              ),
          ),
    );
    const [contagem] = await tx.select({ total: count() }).from(agendamento).where(filtro);
    const linhas = await tx
      .select({
        id: agendamento.id,
        clienteId: agendamento.clienteId,
        profissionalId: agendamento.profissionalId,
        inicio: agendamento.inicio,
        fim: agendamento.fim,
        status: agendamento.status,
        origem: agendamento.origem,
        criadoEm: agendamento.criadoEm,
        atualizadoEm: agendamento.atualizadoEm,
      })
      .from(agendamento)
      .where(filtro)
      .orderBy(
        direcao === 'desc' ? desc(agendamento.inicio) : asc(agendamento.inicio),
        asc(agendamento.id),
      )
      .limit(tamanho)
      .offset((pagina - 1) * tamanho);
    const itens = await itensDe(
      tx,
      barbeariaId,
      linhas.map((linha) => linha.id),
    );
    return {
      itens: linhas.map((linha) => ({ ...linha, itens: itens.get(linha.id) ?? [] })),
      total: contagem?.total ?? 0,
    };
  }

  async ocupacoes(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: string[],
    de: Date,
    ate: Date,
    exceto?: string,
  ): Promise<OcupacaoDoProfissional[]> {
    if (profissionalIds.length === 0) return [];
    return tx
      .select({
        profissionalId: agendamento.profissionalId,
        inicio: agendamento.inicio,
        fim: agendamento.fim,
      })
      .from(agendamento)
      .where(
        and(
          eq(agendamento.tenantId, barbeariaId),
          inArray(agendamento.profissionalId, profissionalIds),
          gte(agendamento.inicio, new Date(de.getTime() - FOLGA_DE_OCUPACAO)),
          lt(agendamento.inicio, ate),
          gt(agendamento.fim, de),
          ne(agendamento.status, 'cancelado'),
          exceto === undefined ? undefined : ne(agendamento.id, exceto),
        ),
      );
  }

  async cargaDoDia(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: string[],
    de: Date,
    ate: Date,
  ): Promise<Map<string, number>> {
    if (profissionalIds.length === 0) return new Map();
    const linhas = await tx
      .select({ profissionalId: agendamento.profissionalId, total: count() })
      .from(agendamento)
      .where(
        and(
          eq(agendamento.tenantId, barbeariaId),
          inArray(agendamento.profissionalId, profissionalIds),
          gte(agendamento.inicio, de),
          lt(agendamento.inicio, ate),
          ne(agendamento.status, 'cancelado'),
        ),
      )
      .groupBy(agendamento.profissionalId);
    return new Map(linhas.map((linha) => [linha.profissionalId, linha.total]));
  }

  registrarEvento(
    tx: TransacaoBanco,
    evento: EventoDeAgendamento,
    ocorridoEm: Date,
  ): Promise<void> {
    return registrarEvento(tx, evento, ocorridoEm);
  }

  auditar(
    tx: TransacaoBanco,
    barbeariaId: string,
    { acao, agendamentoId, atorContaId, ocorridaEm, campos }: AuditoriaAgendamento,
  ): Promise<void> {
    return registrarAuditoria(tx, {
      barbeariaId,
      grupo: 'agendamentos',
      acao,
      ator: { tipo: 'conta', contaId: atorContaId },
      alvo: { tipo: 'agendamento', id: agendamentoId },
      ...(campos === undefined ? {} : { detalhes: { campos } }),
      ocorridaEm,
    });
  }
}
