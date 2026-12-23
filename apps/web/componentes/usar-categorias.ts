'use client';

import { useCallback } from 'react';
import { cliente } from '../sessao/cliente';
import { useCarga } from './usar-carga';

/** Categorias para os seletores (até 100, o máximo da API por página). */
export function useCategorias(
  barbeariaId: string,
  estado: 'ativos' | 'todos',
  aoProibir: () => Promise<void>,
) {
  const buscar = useCallback(
    () => cliente.listarCategorias(barbeariaId, { estado, tamanho: 100 }),
    [barbeariaId, estado],
  );
  return useCarga(buscar, aoProibir);
}
