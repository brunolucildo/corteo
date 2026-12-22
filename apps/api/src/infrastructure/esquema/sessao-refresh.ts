import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sessao } from './sessao.js';

/**
 * Refresh tokens emitidos por sessão (spec 0003, R6). A sessão é a "família": reuso de um refresh
 * já usado encerra a sessão inteira. Só o SHA-256 (hex) do token de 32 bytes é guardado.
 */
export const sessaoRefresh = pgTable(
  'sessao_refresh',
  {
    hash: text('hash').primaryKey(),
    sessaoId: uuid('sessao_id')
      .notNull()
      .references(() => sessao.id),
    emitidoEm: timestamp('emitido_em', { withTimezone: true }).notNull(),
    usadoEm: timestamp('usado_em', { withTimezone: true }),
  },
  (t) => [
    index('sessao_refresh_sessao_id_idx').on(t.sessaoId),
    check('sessao_refresh_hash_sha256', sql`hash ~ '^[0-9a-f]{64}$'`),
  ],
);
