'use client';

import { useEffect } from 'react';

export const CONFIRMAR_DESCARTE = 'Descartar as alterações não salvas?';

/** Com alterações não salvas, o navegador pergunta antes de fechar ou recarregar a página. */
export function useAvisoDeSaida(sujo: boolean): void {
  useEffect(() => {
    if (!sujo) return;
    const avisar = (evento: BeforeUnloadEvent) => evento.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sujo]);
}
