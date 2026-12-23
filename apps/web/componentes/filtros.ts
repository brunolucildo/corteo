import { lerPagina } from './paginacao';

export type EstadoFiltro = 'todos' | 'ativos' | 'inativos';

export interface Filtros {
  pagina: number;
  busca: string;
  /** Padrão da tela: `todos` (o administrador vê também o que desativou). */
  estado: EstadoFiltro;
  categoriaId: string;
  servicoId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filtros a partir da URL; valor inválido (URL editada à mão) é ignorado. */
export function lerFiltros(parametros: { get(nome: string): string | null }): Filtros {
  const estado = parametros.get('estado');
  const categoriaId = parametros.get('categoriaId') ?? '';
  const servicoId = parametros.get('servicoId') ?? '';
  return {
    pagina: lerPagina(parametros.get('pagina')),
    busca: (parametros.get('busca') ?? '').trim().slice(0, 120),
    estado: estado === 'ativos' || estado === 'inativos' ? estado : 'todos',
    categoriaId: UUID.test(categoriaId) ? categoriaId : '',
    servicoId: UUID.test(servicoId) ? servicoId : '',
  };
}

/** URL da lista só com o que difere do padrão. */
export function urlDaLista(caminho: string, filtros: Filtros): string {
  const parametros = new URLSearchParams();
  if (filtros.busca !== '') parametros.set('busca', filtros.busca);
  if (filtros.categoriaId !== '') parametros.set('categoriaId', filtros.categoriaId);
  if (filtros.servicoId !== '') parametros.set('servicoId', filtros.servicoId);
  if (filtros.estado !== 'todos') parametros.set('estado', filtros.estado);
  if (filtros.pagina > 1) parametros.set('pagina', String(filtros.pagina));
  const consulta = parametros.toString();
  return consulta === '' ? caminho : `${caminho}?${consulta}`;
}
