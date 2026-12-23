'use client';

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { CONFIRMAR_DESCARTE } from './usar-aviso-de-saida';

const FOCAVEIS = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Dá a volta no Tab: o `<dialog>` modal deixa o foco escapar para o navegador ou o `body`. */
function prender(evento: KeyboardEvent<HTMLDialogElement>): void {
  const itens = [...evento.currentTarget.querySelectorAll<HTMLElement>(FOCAVEIS)].filter(
    (item) => !item.matches(':disabled') && item.getClientRects().length > 0,
  );
  const primeiro = itens[0];
  const ultimo = itens.at(-1);
  if (!primeiro || !ultimo) return;
  const [limite, destino] = evento.shiftKey ? [primeiro, ultimo] : [ultimo, primeiro];
  if (document.activeElement !== limite) return;
  evento.preventDefault();
  destino.focus();
}

/**
 * Foca `alvo` (ou o título da página) e, se ele sair da tela logo depois (recarga da agenda), leva
 * o foco ao título, a menos que a pessoa já tenha ido para outro lugar.
 */
function devolverFoco(alvo: HTMLElement | null): void {
  const focarTitulo = () => {
    const titulo = document.querySelector<HTMLElement>('h1');
    // `h1` não recebe foco sem `tabindex`.
    titulo?.setAttribute('tabindex', '-1');
    titulo?.focus();
  };
  if (!alvo) {
    focarTitulo();
    return;
  }
  alvo.focus();
  const observador = new MutationObserver(() => {
    if (alvo.isConnected) return;
    parar();
    if (document.activeElement === document.body) focarTitulo();
  });
  const parar = () => {
    observador.disconnect();
    document.removeEventListener('focusin', parar);
  };
  observador.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('focusin', parar);
}

interface Propriedades {
  titulo: string;
  /** Há digitação não salva: fechar pede confirmação. */
  sujo?: boolean;
  aoFechar: () => void;
  /** Para onde vai o foco se quem abriu já não está na tela. */
  retorno?: string;
  children: ReactNode;
}

/** `<dialog>` nativo modal: Esc confirma o descarte e o foco volta à origem. */
export function Dialogo({ titulo, sujo = false, aoFechar, retorno, children }: Propriedades) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();
  const seletor = useRef(retorno);
  seletor.current = retorno;

  useEffect(() => {
    const origem = document.activeElement;
    const elemento = dialogo.current;
    elemento?.showModal();
    return () => {
      elemento?.close();
      devolverFoco(
        origem instanceof HTMLElement && origem.isConnected && origem !== document.body
          ? origem
          : seletor.current
            ? document.querySelector<HTMLElement>(seletor.current)
            : null,
      );
    };
  }, []);

  function fechar() {
    if (sujo && !window.confirm(CONFIRMAR_DESCARTE)) return;
    aoFechar();
  }

  return (
    <dialog
      ref={dialogo}
      className="dialogo"
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key === 'Tab') prender(e);
        if (e.key !== 'Escape') return;
        // Tratado na tecla: o navegador fecha no segundo Esc mesmo com `cancel` recusado.
        e.preventDefault();
        fechar();
      }}
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
    >
      <div className="dialogo-topo">
        <h2 id={id}>{titulo}</h2>
        <button type="button" className="botao botao-secundario" onClick={fechar}>
          Fechar
        </button>
      </div>
      {children}
    </dialog>
  );
}
