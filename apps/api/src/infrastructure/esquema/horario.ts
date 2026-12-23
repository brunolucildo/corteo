import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { profissional } from './profissional.js';
import { colunaTenantId, indicePorTenant } from './tenant.js';

/**
 * Horários do profissional (spec 0008). Todas com RLS por barbearia. Horas em minutos locais desde a
 * meia-noite (1440 = 24:00) e datas sem fuso: o instante é resolvido no fuso da barbearia na leitura.
 * A escrita trava o profissional antes de validar (não há restrição de exclusão aqui).
 */
const identificacao = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: colunaTenantId(),
  profissionalId: uuid('profissional_id').notNull(),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
});

const atualizadoEm = () => timestamp('atualizado_em', { withTimezone: true }).notNull();

type Colunas = Parameters<typeof foreignKey>[0]['columns'];

function doProfissional(nome: string, [tenantId, profissionalId]: Colunas) {
  return foreignKey({
    name: `${nome}_profissional_da_barbearia_fk`,
    columns: [tenantId!, profissionalId!],
    foreignColumns: [profissional.tenantId, profissional.id],
  });
}

/** Faixa de trabalho recorrente; 0 é domingo. Inserida ou apagada, nunca alterada. */
export const jornadaFaixa = pgTable(
  'jornada_faixa',
  {
    ...identificacao(),
    diaSemana: integer('dia_semana').notNull(),
    inicioMinuto: integer('inicio_minuto').notNull(),
    fimMinuto: integer('fim_minuto').notNull(),
  },
  (t) => [
    doProfissional('jornada_faixa', [t.tenantId, t.profissionalId]),
    indicePorTenant('jornada_faixa', t.tenantId),
    index('jornada_faixa_dia_idx').on(t.tenantId, t.profissionalId, t.diaSemana),
    check('jornada_faixa_dia_semana', sql`dia_semana between 0 and 6`),
    check(
      'jornada_faixa_minutos',
      sql`inicio_minuto >= 0 and inicio_minuto < fim_minuto and fim_minuto <= 1440`,
    ),
  ],
);

/** Intervalo recorrente dentro da jornada. Inserido ou apagado, nunca alterado. */
export const jornadaIntervalo = pgTable(
  'jornada_intervalo',
  {
    ...identificacao(),
    diaSemana: integer('dia_semana').notNull(),
    inicioMinuto: integer('inicio_minuto').notNull(),
    fimMinuto: integer('fim_minuto').notNull(),
  },
  (t) => [
    doProfissional('jornada_intervalo', [t.tenantId, t.profissionalId]),
    indicePorTenant('jornada_intervalo', t.tenantId),
    index('jornada_intervalo_dia_idx').on(t.tenantId, t.profissionalId, t.diaSemana),
    check('jornada_intervalo_dia_semana', sql`dia_semana between 0 and 6`),
    check(
      'jornada_intervalo_minutos',
      sql`inicio_minuto >= 0 and inicio_minuto < fim_minuto and fim_minuto <= 1440`,
    ),
  ],
);

export const folga = pgTable(
  'folga',
  {
    ...identificacao(),
    data: date('data', { mode: 'string' }).notNull(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    doProfissional('folga', [t.tenantId, t.profissionalId]),
    indicePorTenant('folga', t.tenantId),
    unique('folga_data_unique').on(t.tenantId, t.profissionalId, t.data),
  ],
);

export const ausencia = pgTable(
  'ausencia',
  {
    ...identificacao(),
    tipo: text('tipo', { enum: ['ferias', 'ausencia'] }).notNull(),
    dataInicio: date('data_inicio', { mode: 'string' }).notNull(),
    dataFim: date('data_fim', { mode: 'string' }).notNull(),
    motivo: text('motivo'),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    doProfissional('ausencia', [t.tenantId, t.profissionalId]),
    indicePorTenant('ausencia', t.tenantId),
    index('ausencia_fim_idx').on(t.tenantId, t.profissionalId, t.dataFim),
    check('ausencia_tipo', sql`tipo in ('ferias', 'ausencia')`),
    check('ausencia_periodo', sql`data_inicio <= data_fim`),
    check('ausencia_motivo_obrigatorio', sql`tipo = 'ferias' or motivo is not null`),
  ],
);

export const bloqueio = pgTable(
  'bloqueio',
  {
    ...identificacao(),
    data: date('data', { mode: 'string' }).notNull(),
    inicioMinuto: integer('inicio_minuto').notNull(),
    fimMinuto: integer('fim_minuto').notNull(),
    motivo: text('motivo'),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    doProfissional('bloqueio', [t.tenantId, t.profissionalId]),
    indicePorTenant('bloqueio', t.tenantId),
    index('bloqueio_data_idx').on(t.tenantId, t.profissionalId, t.data),
    check(
      'bloqueio_minutos',
      sql`inicio_minuto >= 0 and inicio_minuto < fim_minuto and fim_minuto <= 1440`,
    ),
  ],
);
