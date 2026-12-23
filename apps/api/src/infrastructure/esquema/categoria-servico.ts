import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { colunaTenantId, indicePorTenant } from './tenant.js';

/**
 * Categoria de serviço (spec 0006). Com RLS por barbearia; a aplicação nunca apaga e só altera
 * `nome`, `ativa` e `atualizado_em`. Nome único entre as ativas, sem diferenciar maiúsculas.
 * Horários vêm do `Relogio`.
 */
export const categoriaServico = pgTable(
  'categoria_servico',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    nome: text('nome').notNull(),
    ativa: boolean('ativa').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('categoria_servico_tenant_id_id_unique').on(t.tenantId, t.id),
    uniqueIndex('categoria_servico_nome_ativa_unique')
      .on(t.tenantId, sql`lower(${t.nome})`)
      .where(sql`ativa`),
    indicePorTenant('categoria_servico', t.tenantId),
    check('categoria_servico_nome_nao_vazio', sql`length(btrim(nome)) > 0`),
  ],
);
