import type { AgendamentoAlterado } from '../../../shared/eventos.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { calcularFim, type OrigemAgendamento } from '../domain/agendamento.js';
import {
  compararEdicao,
  conferirEditavel,
  exigencias,
  type Comparacao,
  type Edicao,
} from '../domain/edicao.js';
import {
  AgendamentoNaoEncontradoError,
  ProfissionalIndisponivelError,
  RegraVioladaError,
} from '../domain/erros.js';
import { eventoDeAgendamento } from './eventos.js';
import { FORA_DO_HORARIO, INDISPONIVEL, NAO_EXECUTA, NO_PASSADO, noCampo } from './mensagens.js';
import type { EdicaoDeAgendamentos } from './portas-administrativas.js';
import type { Agendamento, ItemAgendado, RepositorioAgendamento } from './portas.js';

export interface PedidoDeRemarcacao {
  barbeariaId: string;
  contaId: string;
  papel: OrigemAgendamento;
  id: string;
  edicao: Edicao;
}

/**
 * Edição de um agendamento dentro da transação de quem chama (spec 0014, R6 e R8; reutilizável pela
 * 0017). Travas (ADR 0033): agendamento → profissionais atual e novo, por id → serviços novos, por
 * id. A sobreposição não é consultada: o banco decide.
 */
export class RemarcarAgendamento {
  constructor(
    private readonly agendamentos: RepositorioAgendamento,
    private readonly edicoes: EdicaoDeAgendamentos,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly servicos: ServicosDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  /** `undefined` = nada mudou: nada gravado, sem evento e sem auditoria. */
  async executar(
    tx: TransacaoBanco,
    { barbeariaId, contaId, papel, id, edicao }: PedidoDeRemarcacao,
  ): Promise<AgendamentoAlterado | undefined> {
    if (!(await this.agendamentos.travar(tx, barbeariaId, id))) {
      throw new AgendamentoNaoEncontradoError();
    }
    const atual = await this.agendamentos.buscar(tx, barbeariaId, id);
    if (!atual) throw new AgendamentoNaoEncontradoError();
    const mudanca = compararEdicao(atual, edicao);
    // As duas travas, sempre na mesma ordem: trocas cruzadas não entram em deadlock.
    const travados = new Map<string, { ativo: boolean } | undefined>();
    for (const profissionalId of [
      ...new Set([atual.profissionalId, mudanca.profissionalId]),
    ].sort()) {
      travados.set(
        profissionalId,
        await this.profissionais.travar(tx, barbeariaId, profissionalId),
      );
    }
    const vigentes = await this.servicos.travarParaAgendar(tx, barbeariaId, mudanca.novos);

    // Depois das travas: a espera por elas não pode deixar passar um horário que já venceu.
    const agora = this.relogio.agora();
    conferirEditavel(atual.status, atual.inicio, agora);
    if (mudanca.campos.length === 0) return undefined;

    const { itens, novos, fim } = montarItens(atual, mudanca, vigentes);
    await this.conferir(tx, barbeariaId, atual, mudanca, itens, fim, agora, travados);
    const { profissionalId, inicio, observacoes, removidos, mudouHorario } = mudanca;
    await this.edicoes.atualizar(tx, barbeariaId, id, {
      profissionalId,
      inicio,
      fim,
      observacoes,
      atualizadoEm: agora,
      removidos,
      novos,
    });

    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...eventoDeAgendamento(
        barbeariaId,
        { ...atual, profissionalId, inicio, fim },
        contaId,
        papel,
      ),
      anterior: {
        profissionalId: atual.profissionalId,
        inicio: atual.inicio.toISOString(),
        fim: atual.fim.toISOString(),
      },
      mudouHorario,
      mudouProfissional: mudanca.mudouProfissional,
    };
    await this.agendamentos.registrarEvento(tx, evento, agora);
    if (papel === 'administrador') {
      await this.agendamentos.auditar(tx, barbeariaId, {
        acao: 'agendamento.alterado',
        agendamentoId: id,
        atorContaId: contaId,
        ocorridaEm: agora,
        campos: mudanca.campos,
      });
    }
    return evento;
  }

  private async conferir(
    tx: TransacaoBanco,
    barbeariaId: string,
    atual: Agendamento,
    mudanca: Comparacao,
    itens: ItemAgendado[],
    fim: Date,
    agora: Date,
    travados: ReadonlyMap<string, { ativo: boolean } | undefined>,
  ): Promise<void> {
    const { profissionalId, inicio } = mudanca;
    const exigido = exigencias({
      ...mudanca,
      fimAumentou: fim > atual.fim,
      todos: itens.map((item) => item.servicoId),
    });
    const profissional = travados.get(profissionalId);
    if (!profissional || (exigido.profissionalAtivo && !profissional.ativo)) {
      throw new ProfissionalIndisponivelError(...noCampo('profissionalId', INDISPONIVEL));
    }
    if (exigido.inicioNoFuturo && inicio <= agora) {
      throw new RegraVioladaError(...noCampo('inicio', NO_PASSADO));
    }
    if (
      exigido.executar.length > 0 &&
      !(await this.profissionais.executaTodos(tx, barbeariaId, profissionalId, exigido.executar))
    ) {
      const campo = mudanca.mudouProfissional ? 'profissionalId' : 'servicoIds';
      throw new ProfissionalIndisponivelError(...noCampo(campo, NAO_EXECUTA));
    }
    if (
      exigido.jornada &&
      !(await this.profissionais.estaDisponivel(tx, barbeariaId, profissionalId, inicio, fim))
    ) {
      throw new ProfissionalIndisponivelError(...noCampo('inicio', FORA_DO_HORARIO));
    }
  }
}

/**
 * Mantidos conservam a cópia; novos levam o valor vigente. O fim só é recalculado se o início ou os
 * serviços mudaram. Serviço novo que não está ativo é recusado.
 */
export function montarItens(
  atual: { fim: Date },
  { inicio, mantidos, removidos, novos, mudouHorario }: Comparacao,
  vigentes: readonly ({ id: string } & Omit<ItemAgendado, 'servicoId'>)[],
): { itens: ItemAgendado[]; novos: ItemAgendado[]; fim: Date } {
  const porId = new Map(vigentes.map((servico) => [servico.id, servico]));
  const entram = novos.flatMap((servicoId) => {
    const servico = porId.get(servicoId);
    if (!servico) return [];
    const { id, ...copia } = servico;
    return [{ servicoId: id, ...copia }];
  });
  if (entram.length !== novos.length) {
    throw new RegraVioladaError(...noCampo('servicoIds', INDISPONIVEL));
  }
  const itens = [...mantidos, ...entram];
  const recalcula = mudouHorario || novos.length > 0 || removidos.length > 0;
  return { itens, novos: entram, fim: recalcula ? calcularFim(inicio, itens) : atual.fim };
}
