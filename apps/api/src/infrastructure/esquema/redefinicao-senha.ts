import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { conta } from './conta.js';

/**
 * Pedido de redefinição de senha (spec 0004): global (identidade, ADR 0005), sem `tenant_id` e fora
 * da RLS. Só o SHA-256 (hex) do token de 32 bytes é guardado. Um token vale enquanto não foi usado,
 * não foi invalidado por um pedido mais novo e não expirou; o índice único parcial garante no máximo
 * um token ativo por conta. Horários vêm do `Relogio`, sem default do banco.
 */
export const redefinicaoSenha = pgTable(
  'redefinicao_senha',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => conta.id),
    tokenHash: text('token_hash').notNull().unique('redefinicao_senha_token_hash_unique'),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    invalidadaEm: timestamp('invalidada_em', { withTimezone: true }),
  },
  (t) => [
    index('redefinicao_senha_conta_id_idx').on(t.contaId),
    uniqueIndex('redefinicao_senha_conta_ativa_unique')
      .on(t.contaId)
      .where(sql`usado_em is null and invalidada_em is null`),
    check('redefinicao_senha_token_hash_sha256', sql`token_hash ~ '^[0-9a-f]{64}$'`),
    check('redefinicao_senha_expira_depois_de_criada', sql`expira_em > criada_em`),
  ],
);
