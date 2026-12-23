import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { colunaTenantId, indicePorTenant } from './tenant.js';
import { vinculo } from './vinculo.js';

/**
 * Profissional (spec 0007). Com RLS por barbearia; a aplicação nunca apaga e só altera
 * `nome_exibicao`, `ativo`, `conta_id` e `atualizado_em`. Pode existir sem conta; com conta, ela
 * precisa ter vínculo na mesma barbearia e vale para um só profissional. Horários vêm do `Relogio`.
 */
export const profissional = pgTable(
  'profissional',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    nomeExibicao: text('nome_exibicao').notNull(),
    ativo: boolean('ativo').notNull(),
    contaId: uuid('conta_id'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('profissional_tenant_id_id_unique').on(t.tenantId, t.id),
    foreignKey({
      name: 'profissional_vinculo_da_barbearia_fk',
      columns: [t.tenantId, t.contaId],
      foreignColumns: [vinculo.tenantId, vinculo.contaId],
    }),
    uniqueIndex('profissional_conta_unique')
      .on(t.tenantId, t.contaId)
      .where(sql`conta_id is not null`),
    indicePorTenant('profissional', t.tenantId),
    check('profissional_nome_nao_vazio', sql`length(btrim(nome_exibicao)) > 0`),
  ],
);
