import { useCallback, useRef } from 'react';

/**
 * Trava de envio em `ref`: dois toques no mesmo ciclo veem o mesmo estado, então `enviando` sozinho
 * não impede o segundo POST.
 */
export function useEnvioUnico(): (trabalho: () => Promise<void>) => Promise<void> {
  const ocupado = useRef(false);
  return useCallback(async (trabalho) => {
    if (ocupado.current) return;
    ocupado.current = true;
    try {
      await trabalho();
    } finally {
      ocupado.current = false;
    }
  }, []);
}
