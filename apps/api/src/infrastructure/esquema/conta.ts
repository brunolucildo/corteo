import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Identidade global (ADR 0005, spec 0003): SEM `tenant_id` e fora da RLS. A aplicação lê e insere; só
 * altera `senha_hash` (redefinição, spec 0004, privilégio por coluna) e nunca apaga. `email` é normalizado (minúsculas) e é dado pessoal; `senha_hash` é PHC
 * Argon2id. O horário de criação vem do `Relogio`, sem default do banco.
 */
export const conta = pgTable(
  'conta',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    email: text('email').notNull().unique('conta_email_unique'),
    senhaHash: text('senha_hash').notNull(),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull(),
  },
  () => [
    check('conta_nome_tamanho', sql`char_length(btrim(nome)) between 1 and 120`),
    check('conta_email_tamanho', sql`char_length(email) between 3 and 254`),
    check('conta_email_normalizado', sql`email = lower(btrim(email))`),
  ],
);
