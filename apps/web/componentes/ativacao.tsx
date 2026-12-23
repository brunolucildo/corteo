'use client';

import { useEffect, useId, useRef, useState } from 'react';

interface Propriedades {
  ativo: boolean;
  ocupado: boolean;
  /** Completa os nomes acessíveis, ex.: "serviço Corte" ou "categoria Cabelo". */
  alvo: string;
  /** Explica o efeito junto da confirmação de desativar. */
  advertencia?: string;
  aoAlternar: (ativo: boolean) => Promise<void>;
}

/** Ativar direto; desativar pede confirmação na própria linha. O foco acompanha a troca de botões. */
export function Ativacao({ ativo, ocupado, alvo, advertencia, aoAlternar }: Propriedades) {
  const idAdvertencia = useId();
  const [confirmando, setConfirmando] = useState(false);
  const principal = useRef<HTMLButtonElement>(null);
  const confirmar = useRef<HTMLButtonElement>(null);
  // Objeto novo a cada pedido: garante a renderização em que o foco é aplicado.
  const [foco, setFoco] = useState<{ alvo: 'principal' | 'confirmar' } | null>(null);

  useEffect(() => {
    if (foco) ({ principal, confirmar })[foco.alvo].current?.focus();
  }, [foco]);

  function pedirConfirmacao(valor: boolean) {
    setConfirmando(valor);
    setFoco({ alvo: valor ? 'confirmar' : 'principal' });
  }

  async function alternar(novo: boolean) {
    if (ocupado) return;
    await aoAlternar(novo);
    setConfirmando(false);
    setFoco({ alvo: 'principal' });
  }

  if (ativo && confirmando) {
    return (
      <>
        {advertencia && (
          <p id={idAdvertencia} className="advertencia">
            {advertencia}
          </p>
        )}
        <button
          ref={confirmar}
          type="button"
          className="botao"
          aria-disabled={ocupado}
          aria-label={`Confirmar desativação de ${alvo}`}
          aria-describedby={advertencia ? idAdvertencia : undefined}
          onClick={() => void alternar(false)}
        >
          Confirmar desativação
        </button>
        <button
          type="button"
          className="botao botao-secundario"
          aria-label={`Cancelar desativação de ${alvo}`}
          onClick={() => pedirConfirmacao(false)}
        >
          Cancelar
        </button>
      </>
    );
  }
  return (
    <button
      ref={principal}
      type="button"
      className="botao botao-secundario"
      aria-disabled={ocupado}
      aria-label={`${ativo ? 'Desativar' : 'Ativar'} ${alvo}`}
      onClick={() => (ativo ? pedirConfirmacao(true) : void alternar(true))}
    >
      {ativo ? 'Desativar' : 'Ativar'}
    </button>
  );
}
