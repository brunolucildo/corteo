import { index, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { barbearia } from './barbearia.js';

/**
 * Recurso de esquema para tabelas de negócio (spec 0002, ADR 0004), parte 1 de 2.
 *
 * Uso:
 *   export const exemplo = pgTable('exemplo', { id: ..., tenantId: colunaTenantId() },
 *     (t) => [indicePorTenant('exemplo', t.tenantId)]);
 *
 * A parte 2 é SQL na migration da tabela: `SELECT habilitar_isolamento_por_barbearia('exemplo');`
 * (ativa e força a RLS, cria a política e concede o DML ao papel da aplicação).
 */
export function colunaTenantId() {
  return uuid('tenant_id')
    .notNull()
    .references(() => barbearia.id);
}

export function indicePorTenant(nomeTabela: string, coluna: AnyPgColumn) {
  return index(`${nomeTabela}_tenant_id_idx`).on(coluna);
}
