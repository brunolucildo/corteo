'use client';

import { useBarbearia } from '../sessao/provedor-barbearia';

/** Carregando ou erro da lista de vínculos; nada quando ela está pronta. */
export function EstadoBarbearias() {
  const { estado, recarregar } = useBarbearia();
  if (estado.tipo === 'carregando') {
    return (
      <p role="status" className="cartao">
        Carregando suas barbearias…
      </p>
    );
  }
  if (estado.tipo === 'erro') {
    return (
      <div role="alert" className="cartao cartao-erro">
        <h2>Não foi possível carregar suas barbearias</h2>
        <p>Tente novamente em instantes.</p>
        <button type="button" className="botao" onClick={() => void recarregar()}>
          Tentar novamente
        </button>
      </div>
    );
  }
  return null;
}
