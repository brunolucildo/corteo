'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Propriedades {
  id: string;
  principal: string;
  detalhe?: string | null | undefined;
  /** Completa os nomes acessíveis, ex.: "folga de 10/01/2027". */
  alvo: string;
  ocupado: boolean;
  /** Devolve a mensagem de erro, ou `null` se não há o que mostrar na linha. */
  aoRemover: () => Promise<string | null>;
  /** Formulário de edição; `fechar` volta à linha com o foco em "Editar". */
  edicao: (fechar: () => void) => ReactNode;
}

/** Item de lista editado e removido na própria linha; o foco acompanha a troca de controles. */
export function LinhaExcecao(propriedades: Propriedades) {
  const { id, principal, detalhe, alvo, ocupado, aoRemover, edicao } = propriedades;
  const [editando, setEditando] = useState(false);
  const botaoEditar = useRef<HTMLButtonElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const botaoRemover = useRef<HTMLButtonElement>(null);
  const botaoConfirmar = useRef<HTMLButtonElement>(null);
  const [foco, setFoco] = useState<{ alvo: 'editar' | 'remover' | 'confirmar' } | null>(null);

  useEffect(() => {
    if (!foco) return;
    const botoes = { editar: botaoEditar, remover: botaoRemover, confirmar: botaoConfirmar };
    botoes[foco.alvo].current?.focus();
  }, [foco]);

  function pedirConfirmacao(valor: boolean) {
    setErro(null);
    setConfirmando(valor);
    setFoco({ alvo: valor ? 'confirmar' : 'remover' });
  }

  function fecharEdicao() {
    setEditando(false);
    setFoco({ alvo: 'editar' });
  }

  async function confirmar() {
    if (ocupado) return;
    setErro(null);
    setErro(await aoRemover());
  }

  return (
    <li className="sessao">
      <div>
        <p className="sessao-agente">{principal}</p>
        {detalhe && <p className="sessao-data">{detalhe}</p>}
      </div>
      {editando ? (
        <div className="edicao-excecao">{edicao(fecharEdicao)}</div>
      ) : (
        <div className="acoes">
          {confirmando ? (
            <>
              <button
                ref={botaoConfirmar}
                type="button"
                className="botao"
                aria-disabled={ocupado}
                aria-label={`Confirmar remoção de ${alvo}`}
                onClick={() => void confirmar()}
              >
                Confirmar remoção
              </button>
              <button
                type="button"
                className="botao botao-secundario"
                aria-label={`Cancelar remoção de ${alvo}`}
                onClick={() => pedirConfirmacao(false)}
              >
                Cancelar
              </button>
            </>
          ) : (
            <>
              <button
                ref={botaoEditar}
                type="button"
                data-editar={id}
                className="botao botao-secundario"
                aria-label={`Editar ${alvo}`}
                onClick={() => {
                  setErro(null);
                  setEditando(true);
                }}
              >
                Editar
              </button>
              <button
                ref={botaoRemover}
                type="button"
                className="botao botao-secundario"
                aria-label={`Remover ${alvo}`}
                onClick={() => pedirConfirmacao(true)}
              >
                Remover
              </button>
            </>
          )}
        </div>
      )}
      {erro && (
        <p role="alert" className="erro-linha">
          {erro}
        </p>
      )}
    </li>
  );
}
