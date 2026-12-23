import { and, asc, count, desc, eq } from 'drizzle-orm';
import { auditoria } from '../../../infrastructure/esquema/auditoria.js';
import { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import { LeituraAuditoriaAcesso, type RegistroDeAcesso } from '../domain/repositorios.js';

export class LeituraAuditoriaAcessoPostgres extends LeituraAuditoriaAcesso {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  listar(
    barbeariaId: string,
    { pagina, tamanho }: Paginacao,
  ): Promise<{ itens: RegistroDeAcesso[]; total: number }> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Filtro explícito além da RLS (ADR 0004).
      const doAcesso = and(eq(auditoria.tenantId, barbeariaId), eq(auditoria.grupo, 'acesso'));
      const [contagem] = await tx.select({ total: count() }).from(auditoria).where(doAcesso);
      const itens = await tx
        .select({
          id: auditoria.id,
          acao: auditoria.acao,
          atorTipo: auditoria.atorTipo,
          atorContaId: auditoria.atorContaId,
          alvoTipo: auditoria.alvoTipo,
          alvoId: auditoria.alvoId,
          detalhes: auditoria.detalhes,
          ocorridaEm: auditoria.ocorridaEm,
        })
        .from(auditoria)
        .where(doAcesso)
        .orderBy(desc(auditoria.ocorridaEm), asc(auditoria.id))
        .limit(tamanho)
        .offset((pagina - 1) * tamanho);
      return { itens, total: contagem?.total ?? 0 };
    });
  }
}
