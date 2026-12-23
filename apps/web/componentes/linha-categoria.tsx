'use client';

import type { CategoriaServico, MudancaCategoria } from '@corteo/cliente-api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Ativacao } from './ativacao';
import { CONFIRMAR_DESCARTE, useAvisoDeSaida } from './usar-aviso-de-saida';

interface Propriedades {
  categoria: CategoriaServico;
  ocupado: boolean;
  /** Devolve a mensagem de erro, ou `null` se não há o que mostrar na linha. */
  aoAlterar: (categoria: CategoriaServico, mudanca: MudancaCategoria) => Promise<string | null>;
}

export function LinhaCategoria({ categoria, ocupado, aoAlterar }: Propriedades) {
  const { id, nome, ativa } = categoria;
  const [rascunho, setRascunho] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const editar = useRef<HTMLButtonElement>(null);
  const [foco, setFoco] = useState<{ alvo: 'campo' | 'editar' } | null>(null);
  const editando = rascunho !== null;
  const sujo = editando && rascunho !== nome;
  useAvisoDeSaida(sujo);

  useEffect(() => {
    if (foco) ({ campo, editar })[foco.alvo].current?.focus();
  }, [foco]);

  function fechar() {
    setErro(null);
    setRascunho(null);
    setFoco({ alvo: 'editar' });
  }

  function cancelar() {
    if (sujo && !window.confirm(CONFIRMAR_DESCARTE)) return;
    fechar();
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado || rascunho === null) return;
    if (!sujo) {
      fechar();
      return;
    }
    setErro(null);
    const mensagem =
      rascunho.trim() === ''
        ? 'Informe o nome da categoria.'
        : await aoAlterar(categoria, { nome: rascunho });
    if (mensagem === null) {
      fechar();
    } else {
      setErro(mensagem);
      setFoco({ alvo: 'campo' });
    }
  }

  return (
    <li className="sessao">
      <div>
        <p className="sessao-agente">
          {nome}
          <span className="selo">{ativa ? 'Ativa' : 'Inativa'}</span>
        </p>
      </div>
      {editando ? (
        <form className="acoes" onSubmit={(e) => void salvar(e)} noValidate>
          <div className="campo">
            <label htmlFor={`nome-${id}`}>Novo nome de {nome}</label>
            <input
              ref={campo}
              id={`nome-${id}`}
              name="nome"
              type="text"
              autoComplete="off"
              maxLength={120}
              value={rascunho}
              aria-invalid={erro ? true : undefined}
              aria-describedby={erro ? `erro-${id}` : undefined}
              onChange={(e) => setRascunho(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="botao"
            aria-disabled={ocupado}
            aria-label={`Salvar nome da categoria ${nome}`}
          >
            Salvar
          </button>
          <button
            type="button"
            className="botao botao-secundario"
            aria-label={`Cancelar edição da categoria ${nome}`}
            onClick={cancelar}
          >
            Cancelar
          </button>
        </form>
      ) : (
        <div className="acoes">
          <button
            ref={editar}
            type="button"
            className="botao botao-secundario"
            aria-label={`Editar categoria ${nome}`}
            onClick={() => {
              setErro(null);
              setRascunho(nome);
              setFoco({ alvo: 'campo' });
            }}
          >
            Editar
          </button>
          <Ativacao
            ativo={ativa}
            ocupado={ocupado}
            alvo={`categoria ${nome}`}
            aoAlternar={async (valor) => {
              setErro(null);
              setErro(await aoAlterar(categoria, { ativa: valor }));
            }}
          />
        </div>
      )}
      {erro && (
        <p id={`erro-${id}`} role="alert" className="erro-linha">
          {erro}
        </p>
      )}
    </li>
  );
}
