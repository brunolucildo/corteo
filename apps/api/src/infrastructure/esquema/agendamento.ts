import { sql } from 'drizzle-orm';
import {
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
import { cliente } from './cliente.js';
import { profissional } from './profissional.js';
import { servico } from './servico.js';
import { colunaTenantId, indicePorTenant } from './tenant.js';

const STATUS = [
  'agendado',
  'confirmado',
  'em_atendimento',
  'concluido',
  'cancelado',
  'cliente_ausente',
] as const;
const PAPEIS_DE_ORIGEM = ['administrador', 'cliente'] as const;
const STATUS_SQL = sql.raw(STATUS.map((s) => `'${s}'`).join(', '));

/**
 * Agendamento (spec 0011). Com RLS por barbearia; a aplicação nunca apaga e só altera `status`,
 * `motivo_cancelamento`, `atualizado_em` e, na edição (migration 0017), `profissional_id`, `inicio`,
 * `fim` e `observacoes`. A não sobreposição por profissional é a restrição de
 * exclusão `agendamento_sem_sobreposicao`, escrita em SQL na migration (o Drizzle não a representa).
 * TEXTO LIVRE (`observacoes`, `motivo_cancelamento`): nunca em log, evento, auditoria ou erro.
 */
export const agendamento = pgTable(
  'agendamento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    clienteId: uuid('cliente_id').notNull(),
    profissionalId: uuid('profissional_id').notNull(),
    inicio: timestamp('inicio', { withTimezone: true }).notNull(),
    fim: timestamp('fim', { withTimezone: true }).notNull(),
    status: text('status', { enum: STATUS }).notNull(),
    origem: text('origem', { enum: PAPEIS_DE_ORIGEM }).notNull(),
    observacoes: text('observacoes'),
    motivoCancelamento: text('motivo_cancelamento'),
    criadoPorContaId: uuid('criado_por_conta_id').notNull(),
    chaveIdempotencia: text('chave_idempotencia'),
    /** SHA-256 do pedido normalizado: a mesma chave só repete o mesmo pedido. */
    resumoPedido: text('resumo_pedido'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('agendamento_tenant_id_id_unique').on(t.tenantId, t.id),
    foreignKey({
      name: 'agendamento_cliente_da_barbearia_fk',
      columns: [t.tenantId, t.clienteId],
      foreignColumns: [cliente.tenantId, cliente.id],
    }),
    foreignKey({
      name: 'agendamento_profissional_da_barbearia_fk',
      columns: [t.tenantId, t.profissionalId],
      foreignColumns: [profissional.tenantId, profissional.id],
    }),
    uniqueIndex('agendamento_chave_unique')
      .on(t.tenantId, t.criadoPorContaId, t.chaveIdempotencia)
      .where(sql`chave_idempotencia is not null`),
    indicePorTenant('agendamento', t.tenantId),
    index('agendamento_inicio_idx').on(t.tenantId, t.inicio, t.id),
    index('agendamento_profissional_idx').on(t.tenantId, t.profissionalId, t.inicio),
    index('agendamento_cliente_idx').on(t.tenantId, t.clienteId, t.inicio),
    check('agendamento_intervalo', sql`inicio < fim`),
    check('agendamento_status', sql`status in (${STATUS_SQL})`),
    check('agendamento_origem', sql`origem in ('administrador', 'cliente')`),
    check('agendamento_observacoes_tamanho', sql`char_length(observacoes) <= 300`),
    check('agendamento_motivo_tamanho', sql`char_length(motivo_cancelamento) <= 200`),
    check(
      'agendamento_motivo_so_cancelado',
      sql`motivo_cancelamento is null or status = 'cancelado'`,
    ),
    check(
      'agendamento_chave_com_resumo',
      sql`(chave_idempotencia is null) = (resumo_pedido is null)`,
    ),
  ],
);

/** Cópia do serviço no momento em que entrou (R2). Nunca alterado; só a edição o apaga (0017). */
export const agendamentoItem = pgTable(
  'agendamento_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    agendamentoId: uuid('agendamento_id').notNull(),
    servicoId: uuid('servico_id').notNull(),
    posicao: integer('posicao').notNull(),
    nome: text('nome').notNull(),
    precoCentavos: integer('preco_centavos').notNull(),
    duracaoMinutos: integer('duracao_minutos').notNull(),
    tempoAdicionalMinutos: integer('tempo_adicional_minutos').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'agendamento_item_agendamento_da_barbearia_fk',
      columns: [t.tenantId, t.agendamentoId],
      foreignColumns: [agendamento.tenantId, agendamento.id],
    }),
    foreignKey({
      name: 'agendamento_item_servico_da_barbearia_fk',
      columns: [t.tenantId, t.servicoId],
      foreignColumns: [servico.tenantId, servico.id],
    }),
    indicePorTenant('agendamento_item', t.tenantId),
    index('agendamento_item_agendamento_idx').on(t.tenantId, t.agendamentoId),
    index('agendamento_item_servico_idx').on(t.tenantId, t.servicoId),
    check('agendamento_item_preco_nao_negativo', sql`preco_centavos >= 0`),
    check('agendamento_item_duracao_positiva', sql`duracao_minutos > 0`),
    check('agendamento_item_tempo_adicional_nao_negativo', sql`tempo_adicional_minutos >= 0`),
  ],
);

/** Cada mudança de status (R9). Inserido, nunca alterado nem apagado. */
export const agendamentoHistoricoStatus = pgTable(
  'agendamento_historico_status',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: colunaTenantId(),
    agendamentoId: uuid('agendamento_id').notNull(),
    statusAnterior: text('status_anterior', { enum: STATUS }),
    statusNovo: text('status_novo', { enum: STATUS }).notNull(),
    atorContaId: uuid('ator_conta_id').notNull(),
    atorPapel: text('ator_papel', { enum: ['cliente', 'barbeiro', 'administrador'] }).notNull(),
    ocorridoEm: timestamp('ocorrido_em', { withTimezone: true }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'agendamento_historico_agendamento_da_barbearia_fk',
      columns: [t.tenantId, t.agendamentoId],
      foreignColumns: [agendamento.tenantId, agendamento.id],
    }),
    indicePorTenant('agendamento_historico_status', t.tenantId),
    index('agendamento_historico_idx').on(t.tenantId, t.agendamentoId, t.ocorridoEm),
    check('agendamento_historico_status_anterior', sql`status_anterior in (${STATUS_SQL})`),
    check('agendamento_historico_status_novo', sql`status_novo in (${STATUS_SQL})`),
    check(
      'agendamento_historico_ator_papel',
      sql`ator_papel in ('cliente', 'barbeiro', 'administrador')`,
    ),
  ],
);
