import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { conta } from './conta.js';
import { colunaTenantId } from './tenant.js';

/** Só identificadores e valores fechados: nunca dado pessoal. */
export interface DetalhesAuditoria {
  papelAnterior?: string;
  papelNovo?: string;
  contaId?: string;
  /** Só NOMES de campos alterados, nunca valores. */
  campos?: string[];
}

/**
 * Registro de auditoria (spec 0005, mecanismo genérico reutilizado pelas demais specs): com RLS por
 * barbearia; a aplicação só insere e lê. Sem dado pessoal. Retenção A DEFINIR (nada é apagado).
 */
export const auditoria = pgTable(
  'auditoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    grupo: text('grupo').notNull(),
    acao: text('acao').notNull(),
    atorTipo: text('ator_tipo').$type<'conta' | 'cli'>().notNull(),
    atorContaId: uuid('ator_conta_id').references(() => conta.id),
    alvoTipo: text('alvo_tipo').notNull(),
    alvoId: uuid('alvo_id').notNull(),
    detalhes: jsonb('detalhes').$type<DetalhesAuditoria>(),
    ocorridaEm: timestamp('ocorrida_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('auditoria_tenant_id_ocorrida_em_idx').on(t.tenantId, t.ocorridaEm.desc(), t.id),
    check('auditoria_ator_tipo_valido', sql`ator_tipo in ('conta', 'cli')`),
    check('auditoria_ator_coerente', sql`(ator_tipo = 'conta') = (ator_conta_id is not null)`),
  ],
);
