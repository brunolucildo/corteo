import { foreignKey, index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { profissional } from './profissional.js';
import { servico } from './servico.js';
import { colunaTenantId } from './tenant.js';

/**
 * Serviços que o profissional executa (spec 0007). Com RLS por barbearia; a aplicação insere e
 * apaga, nunca altera. As chaves compostas impedem referência a outra barbearia.
 */
export const profissionalServico = pgTable(
  'profissional_servico',
  {
    tenantId: colunaTenantId(),
    profissionalId: uuid('profissional_id').notNull(),
    servicoId: uuid('servico_id').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({
      name: 'profissional_servico_pk',
      columns: [t.tenantId, t.profissionalId, t.servicoId],
    }),
    foreignKey({
      name: 'profissional_servico_profissional_da_barbearia_fk',
      columns: [t.tenantId, t.profissionalId],
      foreignColumns: [profissional.tenantId, profissional.id],
    }),
    foreignKey({
      name: 'profissional_servico_servico_da_barbearia_fk',
      columns: [t.tenantId, t.servicoId],
      foreignColumns: [servico.tenantId, servico.id],
    }),
    index('profissional_servico_tenant_id_servico_id_idx').on(t.tenantId, t.servicoId),
  ],
);
