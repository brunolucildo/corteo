'use client';

import type { ErroApi, Resultado } from '@corteo/cliente-api';
import { useCallback, useEffect, useRef, useState } from 'react';

export type Carga<T> =
  { tipo: 'carregando' } | { tipo: 'erro'; erro: ErroApi } | { tipo: 'pronto'; dados: T };

/**
 * Carrega ao montar e quando `buscar` muda (memorize-a com `useCallback`). Respostas atrasadas são
 * descartadas; `aoProibir` revalida o vínculo depois de um 403.
 */
export function useCarga<T>(buscar: () => Promise<Resultado<T>>, aoProibir: () => Promise<void>) {
  const [carga, setCarga] = useState<Carga<T>>({ tipo: 'carregando' });
  const pedido = useRef(0);

  /** `silencioso`: atualiza sem trocar a tela pelo esqueleto. */
  const carregar = useCallback(
    async (silencioso = false) => {
      const meu = ++pedido.current;
      if (!silencioso) setCarga({ tipo: 'carregando' });
      const resultado = await buscar();
      if (meu !== pedido.current) return;
      if (resultado.ok) setCarga({ tipo: 'pronto', dados: resultado.dados });
      else if (resultado.erro.tipo !== 'nao_autenticado') {
        setCarga({ tipo: 'erro', erro: resultado.erro });
        if (resultado.erro.tipo === 'proibido') await aoProibir();
      }
    },
    [buscar, aoProibir],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  /** Troca os dados já carregados (item alterado na própria tela). */
  const alterarDados = useCallback((mudar: (dados: T) => T) => {
    setCarga((atual) =>
      atual.tipo === 'pronto' ? { tipo: 'pronto', dados: mudar(atual.dados) } : atual,
    );
  }, []);

  return { carga, carregar, alterarDados };
}
