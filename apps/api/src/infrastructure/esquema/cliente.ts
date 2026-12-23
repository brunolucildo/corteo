import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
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
 * Cliente da barbearia (spec 0009). DADO PESSOAL: nome, telefone, email, cpf e data_nascimento. Com RLS
 * por barbearia; a aplicação nunca apaga e não altera `conta_id`. CPF (11 dígitos) e conta são únicos
 * na barbearia quando preenchidos. Horários vêm do `Relogio`.
 */
export const cliente = pgTable(
  'cliente',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    contaId: uuid('conta_id'),
    nome: text('nome').notNull(),
    telefone: text('telefone'),
    email: text('email'),
    cpf: text('cpf'),
    dataNascimento: date('data_nascimento', { mode: 'string' }),
    ativo: boolean('ativo').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('cliente_tenant_id_id_unique').on(t.tenantId, t.id),
    foreignKey({
      name: 'cliente_vinculo_da_barbearia_fk',
      columns: [t.tenantId, t.contaId],
      foreignColumns: [vinculo.tenantId, vinculo.contaId],
    }),
    uniqueIndex('cliente_cpf_unique')
      .on(t.tenantId, t.cpf)
      .where(sql`cpf is not null`),
    uniqueIndex('cliente_conta_unique')
      .on(t.tenantId, t.contaId)
      .where(sql`conta_id is not null`),
    indicePorTenant('cliente', t.tenantId),
    check('cliente_nome_tamanho', sql`char_length(nome) between 1 and 120 and nome = btrim(nome)`),
    check('cliente_cpf_formato', sql`cpf ~ '^[0-9]{11}$'`),
    check('cliente_telefone_formato', sql`telefone ~ '^[+][0-9]{8,15}$'`),
    check(
      'cliente_email_normalizado',
      sql`char_length(email) between 3 and 254 and email = lower(btrim(email))`,
    ),
    check('cliente_nascimento_minimo', sql`data_nascimento >= date '1900-01-01'`),
  ],
);
