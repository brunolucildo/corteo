import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { conta } from './conta.js';

/** Aceite versionado dos documentos (spec 0003, R2): global, só leitura e inserção pela aplicação. */
export const consentimento = pgTable(
  'consentimento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => conta.id),
    documento: text('documento').notNull(),
    versao: text('versao').notNull(),
    aceitoEm: timestamp('aceito_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('consentimento_conta_id_idx').on(t.contaId),
    unique('consentimento_conta_documento_versao_unique').on(t.contaId, t.documento, t.versao),
    check('consentimento_documento_valido', sql`documento in ('termos', 'privacidade')`),
    check('consentimento_versao_tamanho', sql`char_length(versao) between 1 and 64`),
  ],
);
