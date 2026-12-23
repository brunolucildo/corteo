'use client';

import type { EstadoAoVivo } from '@corteo/cliente-api';
import { useEffect, useState } from 'react';
import { cliente } from '../sessao/cliente';

const TEXTO: Record<EstadoAoVivo, string> = {
  conectando: 'Conectando…',
  // Ao vivo é o esperado: a região fica vazia.
  ao_vivo: '',
  indisponivel: 'Atualização ao vivo indisponível',
};

/**
 * Acompanha os eventos da barbearia enquanto a página está visível. Com a aba oculta a conexão fecha:
 * o navegador limita as conexões por origem (HTTP/1.1) e as chamadas comuns ficariam esperando.
 */
function useAoVivo(barbeariaId: string): EstadoAoVivo {
  const [estado, setEstado] = useState<EstadoAoVivo>('conectando');

  useEffect(() => {
    let fechar: (() => void) | null = null;
    const ajustar = (): void => {
      if (document.visibilityState === 'hidden') {
        fechar?.();
        fechar = null;
      } else if (!fechar) {
        setEstado('conectando');
        fechar = cliente.acompanharEventos(barbeariaId, { aoEstado: setEstado });
      }
    };
    ajustar();
    document.addEventListener('visibilitychange', ajustar);
    return () => {
      document.removeEventListener('visibilitychange', ajustar);
      fechar?.();
    };
  }, [barbeariaId]);

  return estado;
}

/** Indicador discreto, anunciado sem roubar o foco. */
export function AoVivo({ barbeariaId }: { barbeariaId: string }) {
  const estado = useAoVivo(barbeariaId);
  return (
    <p role="status" data-ao-vivo={estado}>
      {TEXTO[estado]}
    </p>
  );
}
