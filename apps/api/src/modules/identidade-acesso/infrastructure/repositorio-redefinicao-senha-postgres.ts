import { and, eq, gt, isNull } from 'drizzle-orm';
import { conta } from '../../../infrastructure/esquema/conta.js';
import { redefinicaoSenha } from '../../../infrastructure/esquema/redefinicao-senha.js';
import { sessao } from '../../../infrastructure/esquema/sessao.js';
import { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { NovaRedefinicao } from '../domain/redefinicao-senha.js';
import { RepositorioRedefinicaoSenha, type ResultadoRedefinicao } from '../domain/repositorios.js';

/**
 * Redefinição de senha (tabela global, sem RLS; `semBarbearia`). Toda operação que muda o estado
 * trava a linha de `conta` PRIMEIRO (`FOR NO KEY UPDATE`), na mesma ordem, então pedidos e usos
 * simultâneos da mesma conta se serializam sem deadlock e sem dois tokens válidos.
 */
export class RepositorioRedefinicaoSenhaPostgres extends RepositorioRedefinicaoSenha {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  emitir(nova: NovaRedefinicao, agora: Date): Promise<void> {
    return this.executor.semBarbearia(async (tx) => {
      await tx
        .select({ id: conta.id })
        .from(conta)
        .where(eq(conta.id, nova.contaId))
        .for('no key update');
      await tx
        .update(redefinicaoSenha)
        .set({ invalidadaEm: agora })
        .where(
          and(
            eq(redefinicaoSenha.contaId, nova.contaId),
            isNull(redefinicaoSenha.usadoEm),
            isNull(redefinicaoSenha.invalidadaEm),
          ),
        );
      await tx.insert(redefinicaoSenha).values(nova);
    });
  }

  async tokenUtilizavel(tokenHash: string, agora: Date): Promise<boolean> {
    const linhas = await this.executor.semBarbearia((tx) =>
      tx
        .select({ id: redefinicaoSenha.id })
        .from(redefinicaoSenha)
        .where(
          and(
            eq(redefinicaoSenha.tokenHash, tokenHash),
            isNull(redefinicaoSenha.usadoEm),
            isNull(redefinicaoSenha.invalidadaEm),
            gt(redefinicaoSenha.expiraEm, agora),
          ),
        )
        .limit(1),
    );
    return linhas.length > 0;
  }

  redefinir(tokenHash: string, novaSenhaHash: string, agora: Date): Promise<ResultadoRedefinicao> {
    return this.executor.semBarbearia(async (tx): Promise<ResultadoRedefinicao> => {
      // 1) Descobre a conta do token (sem trava ainda).
      const [achado] = await tx
        .select({ contaId: redefinicaoSenha.contaId })
        .from(redefinicaoSenha)
        .where(eq(redefinicaoSenha.tokenHash, tokenHash))
        .limit(1);
      if (!achado) return { tipo: 'recusada' };

      // 2) Trava a conta: usos e pedidos simultâneos se serializam aqui.
      const [dono] = await tx
        .select({ id: conta.id, email: conta.email })
        .from(conta)
        .where(eq(conta.id, achado.contaId))
        .for('no key update');
      if (!dono) return { tipo: 'recusada' };

      // 3) Consome o token de forma CONDICIONAL, já sob a trava (READ COMMITTED reavalia a condição
      //    com o que o vencedor confirmou): só um uso passa; usado, invalidado ou expirado: 0 linhas.
      const consumidos = await tx
        .update(redefinicaoSenha)
        .set({ usadoEm: agora })
        .where(
          and(
            eq(redefinicaoSenha.tokenHash, tokenHash),
            isNull(redefinicaoSenha.usadoEm),
            isNull(redefinicaoSenha.invalidadaEm),
            gt(redefinicaoSenha.expiraEm, agora),
          ),
        )
        .returning({ id: redefinicaoSenha.id });
      if (consumidos.length === 0) return { tipo: 'recusada' };

      // 4) Nova senha e encerramento de TODAS as sessões ativas, na mesma transação.
      await tx.update(conta).set({ senhaHash: novaSenhaHash }).where(eq(conta.id, dono.id));
      await tx
        .update(sessao)
        .set({ encerradaEm: agora })
        .where(and(eq(sessao.contaId, dono.id), isNull(sessao.encerradaEm)));
      return { tipo: 'redefinida', contaId: dono.id, email: dono.email };
    });
  }
}
