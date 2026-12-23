import { jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { colunaTenantId, indicePorTenant } from './tenant.js';

/**
 * Eventos de domínio gravados na transação do dado (spec 0011). Com RLS por barbearia; a aplicação só
 * insere e lê. `dados` leva identificadores e horários, nunca nome nem texto livre. A marcação de
 * processamento e a retenção são da spec 0020.
 */
export const eventoDominio = pgTable(
  'evento_dominio',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    tipo: text('tipo').notNull(),
    agregadoId: uuid('agregado_id').notNull(),
    dados: jsonb('dados')
      .$type<Record<string, string | boolean | Record<string, string>>>()
      .notNull(),
    ocorridoEm: timestamp('ocorrido_em', { withTimezone: true }).notNull(),
  },
  (t) => [indicePorTenant('evento_dominio', t.tenantId)],
);
