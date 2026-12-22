import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Núcleo da plataforma (spec 0002): fica FORA da RLS; o papel da aplicação só lê (SELECT).
 * Alfabeto do código de entrada: dígitos 2-9 e letras A-Z sem I, L e O (sem 0/1 ambíguos).
 */
export const barbearia = pgTable(
  'barbearia',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    codigoEntrada: varchar('codigo_entrada', { length: 8 }).notNull().unique(),
    fusoHorario: text('fuso_horario').notNull(),
    ativa: boolean('ativa').notNull().default(true),
    criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    check('barbearia_codigo_entrada_formato', sql`codigo_entrada ~ '^[2-9A-HJKMNP-Z]{8}$'`),
    check('barbearia_nome_nao_vazio', sql`length(btrim(nome)) > 0`),
  ],
);
