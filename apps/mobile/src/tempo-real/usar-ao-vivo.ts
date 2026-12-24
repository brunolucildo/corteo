import type { EstadoAoVivo, EventoTempoReal } from '@corteo/cliente-api';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSessao } from '../sessao/provedor-sessao';

/**
 * Acompanha os eventos da barbearia enquanto `ativo` e com o app em primeiro plano; fora disso,
 * fecha (são poucas as conexões por conta).
 */
export function useAoVivo(
  barbeariaId: string,
  { ativo, aoEvento }: { ativo: boolean; aoEvento?: (evento: EventoTempoReal) => void },
): EstadoAoVivo {
  const { cliente } = useSessao();
  const [estado, setEstado] = useState<EstadoAoVivo>('conectando');
  // Em `ref`: trocar o ouvinte não reabre a conexão.
  const ouvinte = useRef(aoEvento);
  useEffect(() => {
    ouvinte.current = aoEvento;
  }, [aoEvento]);

  useEffect(() => {
    if (!ativo) return undefined;
    let fechar: (() => void) | null = null;
    const ajustar = (situacao: string): void => {
      // `inactive` (iOS) é passageiro: só o segundo plano fecha.
      if (situacao === 'background') {
        fechar?.();
        fechar = null;
      } else if (situacao === 'active' && !fechar) {
        setEstado('conectando');
        fechar = cliente.acompanharEventos(barbeariaId, {
          aoEstado: setEstado,
          aoEvento: (evento) => ouvinte.current?.(evento),
        });
      }
    };
    ajustar(AppState.currentState === 'background' ? 'background' : 'active');
    const assinatura = AppState.addEventListener('change', ajustar);
    return () => {
      assinatura.remove();
      fechar?.();
    };
  }, [ativo, barbeariaId, cliente]);

  return estado;
}
