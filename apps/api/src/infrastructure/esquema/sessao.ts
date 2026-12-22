import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { conta } from './conta.js';

/**
 * Sessão de login (spec 0003): global (identidade, ADR 0005), sem RLS. Toda leitura filtra por
 * `conta_id`. `agente` é só um rótulo grosso ("Chrome em Windows"), nunca o User-Agent nem o IP.
 */
export const sessao = pgTable(
  'sessao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => conta.id),
    agente: text('agente').notNull(),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
  },
  (t) => [
    index('sessao_conta_id_idx').on(t.contaId),
    check('sessao_agente_tamanho', sql`char_length(agente) between 1 and 40`),
    check('sessao_expira_depois_de_criada', sql`expira_em > criada_em`),
  ],
);
