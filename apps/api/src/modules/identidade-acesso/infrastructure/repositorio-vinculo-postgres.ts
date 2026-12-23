import { and, asc, count, eq, inArray, or } from 'drizzle-orm';
import { barbearia } from '../../../infrastructure/esquema/barbearia.js';
import { conta } from '../../../infrastructure/esquema/conta.js';
import { vinculo } from '../../../infrastructure/esquema/vinculo.js';
import { registrarAuditoria } from '../../../infrastructure/registro-auditoria.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import {
  ExecutorTransacional,
  type TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import {
  LeituraNomeDaConta,
  VinculoDoBarbeiro,
  type MudancaEstadoVinculo,
  type NovoVinculoBarbeiro,
  type VinculoTravado,
} from '../application/portas.js';
import { decidirAlteracao } from '../domain/acessos.js';
import {
  AlteracaoAcesso,
  CadastroVinculoCliente,
  LeituraVinculosProprios,
  RepositorioVinculo,
  type Acesso,
  type NovoVinculoCliente,
  type PedidoAlteracaoAcesso,
  type ResultadoAlteracaoAcesso,
  type VinculoProprio,
} from '../domain/repositorios.js';

export class RepositorioVinculoPostgres extends RepositorioVinculo {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  /** O join só LÊ `barbearia` (núcleo) para recusar barbearia inativa (ADR 0025). */
  buscarAtivo(
    contaId: string,
    barbeariaId: string,
  ): Promise<{ id: string; papel: Papel } | undefined> {
    return this.executor.comConta(contaId, async (tx) => {
      const [linha] = await tx
        .select({ id: vinculo.id, papel: vinculo.papel })
        .from(vinculo)
        .innerJoin(barbearia, eq(barbearia.id, vinculo.tenantId))
        .where(
          and(
            eq(vinculo.contaId, contaId),
            eq(vinculo.tenantId, barbeariaId),
            eq(vinculo.ativo, true),
            eq(barbearia.ativa, true),
          ),
        )
        .limit(1);
      return linha;
    });
  }

  listarDaBarbearia(
    barbeariaId: string,
    { pagina, tamanho }: Paginacao,
  ): Promise<{ itens: Acesso[]; total: number }> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Filtro explícito além da RLS (ADR 0004).
      const daBarbearia = eq(vinculo.tenantId, barbeariaId);
      const [contagem] = await tx.select({ total: count() }).from(vinculo).where(daBarbearia);
      const itens = await tx
        .select({
          id: vinculo.id,
          nome: conta.nome,
          papel: vinculo.papel,
          ativo: vinculo.ativo,
          criadoEm: vinculo.criadoEm,
        })
        .from(vinculo)
        .innerJoin(conta, eq(conta.id, vinculo.contaId))
        .where(daBarbearia)
        .orderBy(asc(vinculo.criadoEm), asc(vinculo.id))
        .limit(tamanho)
        .offset((pagina - 1) * tamanho);
      return { itens, total: contagem?.total ?? 0 };
    });
  }
}

export class LeituraVinculosPropriosPostgres extends LeituraVinculosProprios {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  listarAtivos(contaId: string): Promise<VinculoProprio[]> {
    return this.executor.comConta(contaId, (tx) =>
      tx
        .select({
          barbeariaId: vinculo.tenantId,
          barbeariaNome: barbearia.nome,
          papel: vinculo.papel,
        })
        .from(vinculo)
        .innerJoin(barbearia, eq(barbearia.id, vinculo.tenantId))
        // Filtro explícito por conta além da RLS (ADR 0004).
        .where(
          and(eq(vinculo.contaId, contaId), eq(vinculo.ativo, true), eq(barbearia.ativa, true)),
        )
        .orderBy(asc(barbearia.nome), asc(barbearia.id)),
    );
  }
}

/**
 * Cria o vínculo ativo e a auditoria na transação recebida (da própria barbearia). `undefined` se a
 * conta já tem vínculo, sem erro de banco: a transação de quem chama continua utilizável.
 */
async function inserirVinculo(
  tx: TransacaoBanco,
  novo: NovoVinculoCliente & { papel: Papel; atorContaId: string },
): Promise<{ id: string } | undefined> {
  const { barbeariaId, contaId, papel, atorContaId, criadoEm } = novo;
  const [criado] = await tx
    .insert(vinculo)
    .values({
      tenantId: barbeariaId,
      contaId,
      papel,
      ativo: true,
      criadoEm,
      atualizadoEm: criadoEm,
    })
    .onConflictDoNothing({ target: [vinculo.tenantId, vinculo.contaId] })
    .returning({ id: vinculo.id });
  if (!criado) return undefined;
  await registrarAuditoria(tx, {
    barbeariaId,
    grupo: 'acesso',
    acao: 'vinculo.criado',
    ator: { tipo: 'conta', contaId: atorContaId },
    alvo: { tipo: 'vinculo', id: criado.id },
    detalhes: { papelNovo: papel },
    ocorridaEm: criadoEm,
  });
  return criado;
}

export class CadastroVinculoClientePostgres extends CadastroVinculoCliente {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  criar(novo: NovoVinculoCliente): Promise<{ id: string } | undefined> {
    return this.executor.comBarbearia(novo.barbeariaId, (tx) =>
      inserirVinculo(tx, { ...novo, papel: 'cliente', atorContaId: novo.contaId }),
    );
  }
}

export class VinculoDoBarbeiroPostgres extends VinculoDoBarbeiro {
  travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaIds: readonly string[],
  ): Promise<VinculoTravado[]> {
    // Ordem de id, como em "Acessos": sem deadlock entre as duas operações.
    return tx
      .select({
        id: vinculo.id,
        contaId: vinculo.contaId,
        papel: vinculo.papel,
        ativo: vinculo.ativo,
      })
      .from(vinculo)
      .where(and(eq(vinculo.tenantId, barbeariaId), inArray(vinculo.contaId, [...contaIds])))
      .orderBy(asc(vinculo.id))
      .for('no key update');
  }

  criar(tx: TransacaoBanco, novo: NovoVinculoBarbeiro): Promise<{ id: string } | undefined> {
    return inserirVinculo(tx, { ...novo, papel: 'barbeiro' });
  }

  async definirAtivo(tx: TransacaoBanco, mudanca: MudancaEstadoVinculo): Promise<void> {
    const { barbeariaId, vinculoId, ativo, atorContaId, agora } = mudanca;
    await tx
      .update(vinculo)
      .set({ ativo, atualizadoEm: agora })
      .where(and(eq(vinculo.tenantId, barbeariaId), eq(vinculo.id, vinculoId)));
    await registrarAuditoria(tx, {
      barbeariaId,
      grupo: 'acesso',
      acao: ativo ? 'vinculo.ativado' : 'vinculo.desativado',
      ator: { tipo: 'conta', contaId: atorContaId },
      alvo: { tipo: 'vinculo', id: vinculoId },
      ocorridaEm: agora,
    });
  }
}

export class AlteracaoAcessoPostgres extends AlteracaoAcesso {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  alterar(pedido: PedidoAlteracaoAcesso): Promise<ResultadoAlteracaoAcesso> {
    const { barbeariaId, ator, alvoId, mudanca, agora } = pedido;
    return this.executor.comBarbearia(
      barbeariaId,
      async (tx): Promise<ResultadoAlteracaoAcesso> => {
        const daBarbearia = eq(vinculo.tenantId, barbeariaId);
        // Trava em ordem de id (sem deadlock). Depois de esperar uma trava, o PostgreSQL reavalia o
        // filtro: quem deixou de ser administrador ativo sai da lista.
        const travados = await tx
          .select({
            id: vinculo.id,
            contaId: vinculo.contaId,
            papel: vinculo.papel,
            ativo: vinculo.ativo,
            criadoEm: vinculo.criadoEm,
          })
          .from(vinculo)
          .where(
            and(
              daBarbearia,
              or(
                eq(vinculo.id, alvoId),
                and(eq(vinculo.papel, 'administrador'), eq(vinculo.ativo, true)),
              ),
            ),
          )
          .orderBy(asc(vinculo.id))
          .for('no key update');

        const decisao = decidirAlteracao(travados, ator.vinculoId, alvoId, mudanca);
        if (decisao.tipo !== 'alterar' && decisao.tipo !== 'sem_mudanca') return decisao;

        const alvo = travados.find((v) => v.id === alvoId);
        if (!alvo) throw new Error('alvo_nao_travado');
        const [pessoa] = await tx
          .select({ nome: conta.nome })
          .from(conta)
          .where(eq(conta.id, alvo.contaId));
        if (!pessoa) throw new Error('conta_do_vinculo_ausente');
        const acesso: Acesso = {
          id: alvo.id,
          nome: pessoa.nome,
          papel: alvo.papel,
          ativo: alvo.ativo,
          criadoEm: alvo.criadoEm,
        };
        if (decisao.tipo === 'sem_mudanca') return { tipo: 'sem_mudanca', acesso };

        const { anterior, novo } = decisao;
        await tx
          .update(vinculo)
          .set({ papel: novo.papel, ativo: novo.ativo, atualizadoEm: agora })
          .where(and(daBarbearia, eq(vinculo.id, alvoId)));
        const registro = {
          barbeariaId,
          grupo: 'acesso',
          ator: { tipo: 'conta', contaId: ator.contaId },
          alvo: { tipo: 'vinculo', id: alvoId },
          ocorridaEm: agora,
        } as const;
        if (novo.papel !== anterior.papel) {
          await registrarAuditoria(tx, {
            ...registro,
            acao: 'vinculo.papel_alterado',
            detalhes: { papelAnterior: anterior.papel, papelNovo: novo.papel },
          });
        }
        if (novo.ativo !== anterior.ativo) {
          await registrarAuditoria(tx, {
            ...registro,
            acao: novo.ativo ? 'vinculo.ativado' : 'vinculo.desativado',
          });
        }
        return {
          tipo: 'alterado',
          acesso: { ...acesso, papel: novo.papel, ativo: novo.ativo },
          contaId: alvo.contaId,
          papelAnterior: anterior.papel,
        };
      },
    );
  }
}

/** Só o nome; o JOIN com `vinculo` impede ler conta que não é da barbearia (spec 0009). */
export class LeituraNomeDaContaPostgres extends LeituraNomeDaConta {
  async ler(tx: TransacaoBanco, barbeariaId: string, contaId: string): Promise<string | undefined> {
    const [linha] = await tx
      .select({ nome: conta.nome })
      .from(vinculo)
      .innerJoin(conta, eq(conta.id, vinculo.contaId))
      .where(and(eq(vinculo.tenantId, barbeariaId), eq(vinculo.contaId, contaId)));
    return linha?.nome;
  }
}
