import { asc, desc, eq, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { Estado, Ordenacao } from '../../../shared/listagem.js';

export function filtroDeEstado(ativo: AnyColumn, estado: Estado): SQL | undefined {
  return estado === 'todos' ? undefined : eq(ativo, estado === 'ativos');
}

/** `strpos` compara texto literal: `%` e `_` não são curingas. */
export function filtroDeBusca(nome: AnyColumn, busca: string | undefined): SQL | undefined {
  return busca === undefined ? undefined : sql`strpos(lower(${nome}), lower(${busca})) > 0`;
}

/** Ordem de dicionário em pt-BR (acentos junto da letra base). */
export function porNome(nome: AnyColumn): SQL {
  return sql`${nome} collate "pt-BR-x-icu"`;
}

export function emDirecao(
  expressao: AnyColumn | SQL,
  direcao: Ordenacao<string>['direcao'] = 'asc',
): SQL {
  return direcao === 'desc' ? desc(expressao) : asc(expressao);
}
