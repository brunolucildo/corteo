import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export interface ConexaoAdmin {
  banco: NodePgDatabase;
  encerrar(): Promise<void>;
}

/**
 * ÚNICO ponto que abre conexão com o papel administrativo (`DATABASE_ADMIN_URL`, BYPASSRLS).
 * Vive em `src/cli/` e a regra `api-sem-conexao-administrativa` impede a API de importá-lo.
 */
export function abrirConexaoAdmin(urlConexao: string): ConexaoAdmin {
  const pool = new pg.Pool({
    connectionString: urlConexao,
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10_000,
  });
  pool.on('error', () => undefined);
  return { banco: drizzle(pool), encerrar: () => pool.end() };
}
