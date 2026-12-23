import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { Papel } from '../../shared/autenticacao/papel.js';
import { conta } from './conta.js';
import { colunaTenantId, indicePorTenant } from './tenant.js';

/**
 * Vínculo conta–barbearia (spec 0005, ADR 0005): no máximo um por par. Com RLS por barbearia; a
 * migration acrescenta a política de leitura por `conta_id` (antes de haver barbearia escolhida). A
 * aplicação só altera `papel`, `ativo` e `atualizado_em` e nunca apaga. Horários vêm do `Relogio`.
 */
export const vinculo = pgTable(
  'vinculo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => conta.id),
    papel: text('papel').$type<Papel>().notNull(),
    ativo: boolean('ativo').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('vinculo_tenant_id_conta_id_unique').on(t.tenantId, t.contaId),
    unique('vinculo_tenant_id_id_unique').on(t.tenantId, t.id),
    index('vinculo_conta_id_idx').on(t.contaId),
    indicePorTenant('vinculo', t.tenantId),
    check('vinculo_papel_valido', sql`papel in ('cliente', 'barbeiro', 'administrador')`),
  ],
);
