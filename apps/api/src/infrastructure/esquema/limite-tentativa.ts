import { sql } from 'drizzle-orm';
import { check, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Limite de tentativas (spec 0003, R8; reutilizável pelas specs 0004, 0005 e 0007): global, sem
 * `tenant_id` e fora da RLS. A `chave` é um HMAC-SHA256 (hex) de escopo + e-mail normalizado + IP,
 * com `LIMITE_SEGREDO`: nenhum dado pessoal em claro. Horários vêm do `Relogio`, sem default do banco.
 */
export const limiteTentativa = pgTable(
  'limite_tentativa',
  {
    chave: text('chave').primaryKey(),
    escopo: text('escopo').notNull(),
    falhas: integer('falhas').notNull(),
    janelaInicio: timestamp('janela_inicio', { withTimezone: true }).notNull(),
    bloqueadoAte: timestamp('bloqueado_ate', { withTimezone: true }),
  },
  () => [
    check('limite_tentativa_chave_hmac', sql`chave ~ '^[0-9a-f]{64}$'`),
    check('limite_tentativa_escopo_tamanho', sql`char_length(escopo) between 1 and 40`),
    check('limite_tentativa_falhas_positivas', sql`falhas >= 1`),
  ],
);
