// Verificação reutilizável do isolamento por barbearia (spec 0002). Usada nos testes de integração e
// na prova de sensibilidade: com a RLS desabilitada ela PRECISA acusar vazamento.
import { sql } from 'drizzle-orm';
import type { ExecutorTransacional } from '../src/shared/executor-transacional.js';

export interface ResultadoIsolamento {
  /** Linhas de OUTRAS barbearias visíveis dentro do escopo da barbearia informada. */
  linhasDeOutras: number;
  /** Linhas visíveis sem barbearia definida (deveria ser 0). */
  linhasSemBarbearia: number;
}

/** `tabela` é um identificador fixo do teste (nunca entrada externa). */
export async function medirVazamento(
  executor: ExecutorTransacional,
  barbeariaId: string,
  tabela: string,
): Promise<ResultadoIsolamento> {
  const consulta = sql`select count(*)::int as total from ${sql.identifier(tabela)}`;
  const semBarbearia = await executor.semBarbearia(async (tx) => tx.execute(consulta));
  const dentro = await executor.comBarbearia(barbeariaId, async (tx) =>
    tx.execute(
      sql`select count(*)::int as total from ${sql.identifier(tabela)} where tenant_id <> ${barbeariaId}::uuid`,
    ),
  );
  return {
    linhasDeOutras: Number((dentro.rows[0] as { total: number }).total),
    linhasSemBarbearia: Number((semBarbearia.rows[0] as { total: number }).total),
  };
}

export function houveVazamento(r: ResultadoIsolamento): boolean {
  return r.linhasDeOutras > 0 || r.linhasSemBarbearia > 0;
}
