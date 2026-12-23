'use client';

import { useCallback } from 'react';
import { cliente } from '../sessao/cliente';
import { lerTodasAsPaginas } from './dados-profissional';
import { useCarga } from './usar-carga';

/** Todos os serviços para os seletores, página a página. */
export function useTodosServicos(
  barbeariaId: string,
  estado: 'ativos' | 'todos',
  aoProibir: () => Promise<void>,
) {
  const buscar = useCallback(
    () =>
      lerTodasAsPaginas((pagina) =>
        cliente.listarServicos(barbeariaId, { estado, pagina, tamanho: 100 }),
      ),
    [barbeariaId, estado],
  );
  return useCarga(buscar, aoProibir);
}
