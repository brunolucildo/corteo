'use client';

import type { Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, type ReactNode } from 'react';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { EstadoBarbearias } from './estado-barbearias';

/** Revalida o próprio vínculo (403 ou mudança no próprio acesso); sem ele, volta à conta. */
export function useRevalidarVinculo(barbeariaId: string): () => Promise<void> {
  const roteador = useRouter();
  const { recarregar } = useBarbearia();
  return useCallback(async () => {
    const vinculos = await recarregar();
    if (vinculos && !vinculos.some((v) => v.barbeariaId === barbeariaId)) {
      roteador.replace('/area');
    }
  }, [barbeariaId, recarregar, roteador]);
}

interface Propriedades {
  titulo: string;
  /** Completa a frase "Só administradores veem …". */
  recurso: string;
  children: (barbearia: Vinculo) => ReactNode;
  /** Telas em grade (agenda). */
  largo?: boolean;
}

/** Página só para administrador da barbearia selecionada (quem decide o acesso de fato é a API). */
export function GuardaAdministrador({ titulo, recurso, children, largo }: Propriedades) {
  const roteador = useRouter();
  const { estado, selecionada } = useBarbearia();
  const destino =
    estado.tipo !== 'pronto' || selecionada
      ? null
      : estado.vinculos.length > 1
        ? '/area/barbearias'
        : '/area';

  useEffect(() => {
    if (destino) roteador.replace(destino);
  }, [destino, roteador]);

  return (
    <main id="conteudo" className={largo ? 'principal principal-larga' : 'principal'}>
      <h1>{titulo}</h1>
      <EstadoBarbearias />
      {selecionada &&
        (selecionada.papel === 'administrador' ? (
          <Fragment key={selecionada.barbeariaId}>{children(selecionada)}</Fragment>
        ) : (
          <div role="alert" className="cartao cartao-erro">
            <h2>Acesso restrito</h2>
            <p>
              Só administradores veem {recurso} de {selecionada.barbeariaNome}.
            </p>
            <p>
              <Link href="/area">Voltar para Minha conta</Link>
            </p>
          </div>
        ))}
    </main>
  );
}
