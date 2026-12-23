import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { conta } from '../../../infrastructure/esquema/conta.js';
import { sessao } from '../../../infrastructure/esquema/sessao.js';
import { sessaoRefresh } from '../../../infrastructure/esquema/sessao-refresh.js';
import { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { SenhaAlteradaError } from '../domain/erros.js';
import { RepositorioSessao, type ResultadoRotacao } from '../domain/repositorios.js';
import { decidirRenovacao, type NovaSessao, type Sessao } from '../domain/sessao.js';

const COLUNAS_SESSAO = {
  id: sessao.id,
  contaId: sessao.contaId,
  agente: sessao.agente,
  criadaEm: sessao.criadaEm,
  expiraEm: sessao.expiraEm,
  encerradaEm: sessao.encerradaEm,
};

/**
 * Sessões e refresh (tabelas globais, sem RLS). Toda leitura de sessão filtra por `conta_id` quando
 * a conta é conhecida; a rotação parte do hash do refresh, que é segredo de posse.
 */
export class RepositorioSessaoPostgres extends RepositorioSessao {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  abrir(
    nova: NovaSessao,
    refreshHash: string,
    agora: Date,
    senhaHashVerificado: string,
  ): Promise<{ id: string }> {
    return this.executor.semBarbearia(async (tx) => {
      // Trava a conta em modo compartilhado: uma redefinição em curso (`FOR NO KEY UPDATE`) termina
      // antes; relida a linha, se a senha mudou a sessão NÃO é criada (corrida login × redefinição).
      const [dono] = await tx
        .select({ senhaHash: conta.senhaHash })
        .from(conta)
        .where(eq(conta.id, nova.contaId))
        .for('share');
      if (!dono || dono.senhaHash !== senhaHashVerificado) throw new SenhaAlteradaError();
      const [linha] = await tx.insert(sessao).values(nova).returning({ id: sessao.id });
      if (!linha) throw new Error('insercao_sem_retorno');
      await tx
        .insert(sessaoRefresh)
        .values({ hash: refreshHash, sessaoId: linha.id, emitidoEm: agora });
      return { id: linha.id };
    });
  }

  buscarPorId(sessaoId: string, contaId: string): Promise<Sessao | undefined> {
    return this.executor.semBarbearia(async (tx) => {
      const [linha] = await tx
        .select(COLUNAS_SESSAO)
        .from(sessao)
        .where(and(eq(sessao.id, sessaoId), eq(sessao.contaId, contaId)))
        .limit(1);
      return linha;
    });
  }

  rotacionar(hashApresentado: string, novoHash: string, agora: Date): Promise<ResultadoRotacao> {
    return this.executor.semBarbearia(async (tx): Promise<ResultadoRotacao> => {
      // 1) Descobre a sessão do refresh (sem trava ainda).
      const [achado] = await tx
        .select({ sessaoId: sessaoRefresh.sessaoId })
        .from(sessaoRefresh)
        .where(eq(sessaoRefresh.hash, hashApresentado))
        .limit(1);
      if (!achado) return { tipo: 'recusado' };

      // 2) Trava a sessão: renovações simultâneas do mesmo refresh se serializam aqui.
      const [atual] = await tx
        .select(COLUNAS_SESSAO)
        .from(sessao)
        .where(eq(sessao.id, achado.sessaoId))
        .for('update');
      if (!atual) return { tipo: 'recusado' };

      // 3) Relê o refresh já sob a trava (READ COMMITTED: enxerga o `usado_em` do vencedor).
      const [refresh] = await tx
        .select()
        .from(sessaoRefresh)
        .where(eq(sessaoRefresh.hash, hashApresentado))
        .limit(1);
      if (!refresh) return { tipo: 'recusado' };

      const decisao = decidirRenovacao(atual, refresh, agora);
      if (decisao === 'recusar') return { tipo: 'recusado' };
      if (decisao === 'reuso') {
        // Não lança: o encerramento precisa ser confirmado (COMMIT); o 401 sai depois, na aplicação.
        await tx.update(sessao).set({ encerradaEm: agora }).where(eq(sessao.id, atual.id));
        return { tipo: 'reuso' };
      }

      await tx
        .update(sessaoRefresh)
        .set({ usadoEm: agora })
        .where(eq(sessaoRefresh.hash, hashApresentado));
      await tx
        .insert(sessaoRefresh)
        .values({ hash: novoHash, sessaoId: atual.id, emitidoEm: agora });
      return {
        tipo: 'renovado',
        contaId: atual.contaId,
        sessaoId: atual.id,
        expiraEm: atual.expiraEm,
      };
    });
  }

  listarAtivas(contaId: string, agora: Date): Promise<Sessao[]> {
    return this.executor.semBarbearia((tx) =>
      tx
        .select(COLUNAS_SESSAO)
        .from(sessao)
        .where(
          and(eq(sessao.contaId, contaId), isNull(sessao.encerradaEm), gt(sessao.expiraEm, agora)),
        )
        .orderBy(desc(sessao.criadaEm), desc(sessao.id)),
    );
  }

  encerrar(sessaoId: string, contaId: string, agora: Date): Promise<'encerrada' | 'inexistente'> {
    return this.executor.semBarbearia(async (tx) => {
      // Sempre com `conta_id`: sessão de outra conta é indistinguível de inexistente.
      const [achada] = await tx
        .select({ id: sessao.id })
        .from(sessao)
        .where(and(eq(sessao.id, sessaoId), eq(sessao.contaId, contaId)))
        .limit(1);
      if (!achada) return 'inexistente';
      await tx
        .update(sessao)
        .set({ encerradaEm: agora })
        .where(
          and(eq(sessao.id, sessaoId), eq(sessao.contaId, contaId), isNull(sessao.encerradaEm)),
        );
      return 'encerrada';
    });
  }

  async encerrarPorRefresh(hashApresentado: string, agora: Date): Promise<void> {
    await this.executor.semBarbearia((tx) =>
      tx
        .update(sessao)
        .set({ encerradaEm: agora })
        .where(
          and(
            isNull(sessao.encerradaEm),
            sql`${sessao.id} in (select ${sessaoRefresh.sessaoId} from ${sessaoRefresh} where ${sessaoRefresh.hash} = ${hashApresentado})`,
          ),
        ),
    );
  }
}
