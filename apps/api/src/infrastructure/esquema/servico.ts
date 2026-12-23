import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { categoriaServico } from './categoria-servico.js';
import { colunaTenantId, indicePorTenant } from './tenant.js';

/**
 * Serviço (spec 0006). Com RLS por barbearia; a aplicação nunca apaga. A chave estrangeira composta
 * impede categoria de outra barbearia. Dinheiro é inteiro em centavos; durações, minutos inteiros.
 */
export const servico = pgTable(
  'servico',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    categoriaId: uuid('categoria_id').notNull(),
    nome: text('nome').notNull(),
    descricao: text('descricao'),
    precoCentavos: integer('preco_centavos').notNull(),
    duracaoMinutos: integer('duracao_minutos').notNull(),
    tempoAdicionalMinutos: integer('tempo_adicional_minutos').notNull(),
    intervaloInicioMinutos: integer('intervalo_inicio_minutos').notNull().default(15),
    ativo: boolean('ativo').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('servico_tenant_id_id_unique').on(t.tenantId, t.id),
    foreignKey({
      name: 'servico_categoria_da_barbearia_fk',
      columns: [t.tenantId, t.categoriaId],
      foreignColumns: [categoriaServico.tenantId, categoriaServico.id],
    }),
    uniqueIndex('servico_nome_ativo_unique')
      .on(t.tenantId, sql`lower(${t.nome})`)
      .where(sql`ativo`),
    index('servico_tenant_id_categoria_id_idx').on(t.tenantId, t.categoriaId),
    indicePorTenant('servico', t.tenantId),
    check('servico_preco_nao_negativo', sql`preco_centavos >= 0`),
    check('servico_duracao_positiva', sql`duracao_minutos > 0`),
    check('servico_tempo_adicional_nao_negativo', sql`tempo_adicional_minutos >= 0`),
    check('servico_intervalo_inicio_positivo', sql`intervalo_inicio_minutos > 0`),
    check('servico_nome_nao_vazio', sql`length(btrim(nome)) > 0`),
  ],
);
