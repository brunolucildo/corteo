import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

/** Tempo máximo (ms) para conectar e para executar uma consulta de saúde. */
export const TIMEOUT_BANCO_MS = 2000;

export type Banco = NodePgDatabase;

export interface ConexaoBanco {
  pool: pg.Pool;
  banco: Banco;
}

/**
 * Cria o pool sem conectar (conexão preguiçosa): a API sobe mesmo sem banco.
 * Timeouts curtos e nenhum retry automático.
 */
export function criarConexaoBanco(
  urlConexao: string,
  timeoutMs: number = TIMEOUT_BANCO_MS,
): ConexaoBanco {
  const pool = new pg.Pool({
    connectionString: urlConexao,
    connectionTimeoutMillis: timeoutMs,
    query_timeout: timeoutMs,
    statement_timeout: timeoutMs,
    max: 10,
  });
  // Sem este ouvinte, a queda de uma conexão ociosa derrubaria o processo (evento 'error' sem tratador).
  pool.on('error', () => undefined);
  return { pool, banco: drizzle(pool) };
}
