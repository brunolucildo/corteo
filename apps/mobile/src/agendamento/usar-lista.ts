import type { ErroApi, Resultado } from '@corteo/cliente-api';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useAgendamento } from './provedor-agendamento';

export type Carga<T> =
  { tipo: 'carregando' } | { tipo: 'erro'; erro: ErroApi } | { tipo: 'pronto'; dados: T };

/**
 * Carrega ao mostrar o passo e de novo, em silêncio, cada vez que ele volta a ser mostrado. A falha
 * silenciosa sem resposta do servidor mantém o que já estava na tela. `buscar` precisa ser estável
 * (`useCallback`).
 */
export function useLista<T>(
  buscar: () => Promise<Resultado<T>>,
  aoCarregar?: (dados: T) => void,
): { carga: Carga<T>; recarregar: () => void } {
  const { tratarProibido } = useAgendamento();
  const [carga, setCarga] = useState<Carga<T>>({ tipo: 'carregando' });
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    setCarga((atual) => (atual.tipo === 'erro' ? { tipo: 'carregando' } : atual));
    const resultado = await buscar();
    if (meu !== pedido.current) return;
    if (resultado.ok) {
      setCarga({ tipo: 'pronto', dados: resultado.dados });
      aoCarregar?.(resultado.dados);
    } else if (!tratarProibido(resultado.erro) && resultado.erro.tipo !== 'nao_autenticado') {
      setCarga((atual) =>
        resultado.erro.tipo === 'indisponivel' && atual.tipo === 'pronto'
          ? atual
          : { tipo: 'erro', erro: resultado.erro },
      );
    }
  }, [buscar, aoCarregar, tratarProibido]);

  useFocusEffect(
    useCallback(() => {
      void carregar();
      // Fora do passo, a resposta do pedido no ar não vale mais.
      return () => {
        pedido.current += 1;
      };
    }, [carregar]),
  );

  return { carga, recarregar: () => void carregar() };
}
