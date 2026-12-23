import { and, asc, count, eq, or, sql, type SQL } from 'drizzle-orm';
import { cliente } from '../../../infrastructure/esquema/cliente.js';
import { violaRestricaoUnica } from '../../../infrastructure/erro-postgres.js';
import {
  emDirecao,
  filtroDeBusca,
  filtroDeEstado,
  porNome,
} from '../../../infrastructure/listagem-sql.js';
import { registrarAuditoria } from '../../../infrastructure/registro-auditoria.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import {
  RepositorioCliente,
  type AuditoriaCliente,
  type ConsultaClientes,
  type NovoClienteDeConta,
} from '../application/portas.js';
import type { AlteracaoDeCliente, Cliente, DadosCliente } from '../domain/cliente.js';
import { CpfRepetidoError } from '../domain/erros.js';
import { digitosDeBuscaPorTelefone } from '../domain/telefone.js';

const COLUNAS = {
  id: cliente.id,
  contaId: cliente.contaId,
  nome: cliente.nome,
  telefone: cliente.telefone,
  email: cliente.email,
  cpf: cliente.cpf,
  dataNascimento: cliente.dataNascimento,
  ativo: cliente.ativo,
  criadoEm: cliente.criadoEm,
  atualizadoEm: cliente.atualizadoEm,
};

/** Filtro explícito além da RLS (ADR 0004). */
function este(barbeariaId: string, id: string) {
  return and(eq(cliente.tenantId, barbeariaId), eq(cliente.id, id));
}

/**
 * O erro do driver traz o CPF no `detail` e nos parâmetros: é trocado pelo erro de domínio, que não
 * carrega nada.
 */
async function semCpfRepetido<T>(escrever: () => PromiseLike<T>): Promise<T> {
  try {
    return await escrever();
  } catch (erro) {
    if (violaRestricaoUnica(erro, 'cliente_cpf_unique')) throw new CpfRepetidoError();
    throw erro;
  }
}

/** Nome e e-mail por trecho literal; telefone só quando o texto parece um telefone. */
function filtroDeClientes(busca: string | undefined): SQL | undefined {
  if (busca === undefined) return undefined;
  const digitos = digitosDeBuscaPorTelefone(busca);
  return or(
    filtroDeBusca(cliente.nome, busca),
    filtroDeBusca(cliente.email, busca),
    digitos === undefined ? undefined : sql`strpos(${cliente.telefone}, ${digitos}) > 0`,
  );
}

export class RepositorioClientePostgres extends RepositorioCliente {
  async inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    dados: DadosCliente,
    agora: Date,
  ): Promise<Cliente> {
    const [criado] = await semCpfRepetido(() =>
      tx
        .insert(cliente)
        .values({ ...dados, tenantId: barbeariaId, criadoEm: agora, atualizadoEm: agora })
        .returning(COLUNAS),
    );
    if (!criado) throw new Error('cliente_nao_inserido');
    return criado;
  }

  async inserirDaConta(
    tx: TransacaoBanco,
    barbeariaId: string,
    { contaId, nome }: NovoClienteDeConta,
    agora: Date,
  ): Promise<{ id: string } | undefined> {
    const [criado] = await tx
      .insert(cliente)
      .values({
        tenantId: barbeariaId,
        contaId,
        nome,
        ativo: true,
        criadoEm: agora,
        atualizadoEm: agora,
      })
      .onConflictDoNothing({
        target: [cliente.tenantId, cliente.contaId],
        where: sql`conta_id is not null`,
      })
      .returning({ id: cliente.id });
    return criado;
  }

  async buscarPorId(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Cliente | undefined> {
    const [linha] = await tx.select(COLUNAS).from(cliente).where(este(barbeariaId, id));
    return linha;
  }

  async travar(tx: TransacaoBanco, barbeariaId: string, id: string): Promise<Cliente | undefined> {
    const [linha] = await tx
      .select(COLUNAS)
      .from(cliente)
      .where(este(barbeariaId, id))
      .for('no key update');
    return linha;
  }

  async atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    mudancas: AlteracaoDeCliente,
    agora: Date,
  ): Promise<Cliente> {
    const [alterado] = await semCpfRepetido(() =>
      tx
        .update(cliente)
        .set({ ...mudancas, atualizadoEm: agora })
        .where(este(barbeariaId, id))
        .returning(COLUNAS),
    );
    if (!alterado) throw new Error('cliente_alterado_ausente');
    return alterado;
  }

  async listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    { pagina, tamanho, busca, estado = 'ativos', ordenacao }: ConsultaClientes,
  ): Promise<{ itens: Cliente[]; total: number }> {
    const recorte = and(
      eq(cliente.tenantId, barbeariaId),
      filtroDeEstado(cliente.ativo, estado),
      filtroDeClientes(busca),
    );
    const [contagem] = await tx.select({ total: count() }).from(cliente).where(recorte);
    const ordens = { nome: porNome(cliente.nome), atualizadoEm: cliente.atualizadoEm };
    const itens = await tx
      .select(COLUNAS)
      .from(cliente)
      .where(recorte)
      .orderBy(emDirecao(ordens[ordenacao?.campo ?? 'nome'], ordenacao?.direcao), asc(cliente.id))
      .limit(tamanho)
      .offset((pagina - 1) * tamanho);
    return { itens, total: contagem?.total ?? 0 };
  }

  auditar(
    tx: TransacaoBanco,
    barbeariaId: string,
    { acao, clienteId, atorContaId, campos, ocorridaEm }: AuditoriaCliente,
  ): Promise<void> {
    return registrarAuditoria(tx, {
      barbeariaId,
      grupo: 'clientes',
      acao,
      ator: { tipo: 'conta', contaId: atorContaId },
      alvo: { tipo: 'cliente', id: clienteId },
      ...(campos === undefined ? {} : { detalhes: { campos } }),
      ocorridaEm,
    });
  }
}
