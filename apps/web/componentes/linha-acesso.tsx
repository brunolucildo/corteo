'use client';

import type { Acesso, MudancaAcesso, Papel } from '@corteo/cliente-api';
import { useEffect, useRef, useState } from 'react';
import { PAPEIS, ROTULO_PAPEL } from './papeis';

const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' });

interface Propriedades {
  acesso: Acesso;
  ocupado: boolean;
  /** Devolve a mensagem de erro, ou `null` se não há o que mostrar na linha. */
  aoAlterar: (acesso: Acesso, mudanca: MudancaAcesso) => Promise<string | null>;
}

export function LinhaAcesso({ acesso, ocupado, aoAlterar }: Propriedades) {
  const [papel, setPapel] = useState<Papel>(acesso.papel);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const selecao = useRef<HTMLSelectElement>(null);
  const alternar = useRef<HTMLButtonElement>(null);
  const confirmar = useRef<HTMLButtonElement>(null);
  // Objeto novo a cada pedido: garante a renderização em que o foco é aplicado.
  const [foco, setFoco] = useState<{ alvo: 'selecao' | 'alternar' | 'confirmar' } | null>(null);
  const idPapel = `papel-${acesso.id}`;
  const { nome } = acesso;

  // Os botões trocam conforme o estado: o foco acompanha, sem cair no início da página.
  useEffect(() => {
    if (foco) ({ selecao, alternar, confirmar })[foco.alvo].current?.focus();
  }, [foco]);

  async function alterar(mudanca: MudancaAcesso, depois: 'selecao' | 'alternar') {
    if (ocupado) return;
    setErro(null);
    const mensagem = await aoAlterar(acesso, mudanca);
    if (mensagem !== null) {
      setErro(mensagem);
      setPapel(acesso.papel);
    }
    setFoco({ alvo: depois });
    setConfirmando(false);
  }

  function pedirConfirmacao(valor: boolean) {
    setErro(null);
    setFoco({ alvo: valor ? 'confirmar' : 'alternar' });
    setConfirmando(valor);
  }

  return (
    <li className="sessao">
      <div>
        <p className="sessao-agente">
          {nome}
          <span className="selo">{acesso.ativo ? 'Ativo' : 'Inativo'}</span>
        </p>
        <p className="sessao-data">
          {ROTULO_PAPEL[acesso.papel]} · desde{' '}
          <time dateTime={acesso.criadoEm}>{formatoData.format(new Date(acesso.criadoEm))}</time>
        </p>
      </div>
      <div className="acoes">
        <div className="campo">
          <label htmlFor={idPapel}>Papel</label>
          <select
            ref={selecao}
            id={idPapel}
            aria-label={`Papel de ${nome}`}
            value={papel}
            onChange={(e) => {
              setErro(null);
              setPapel(e.target.value as Papel);
            }}
          >
            {PAPEIS.map((opcao) => (
              <option key={opcao} value={opcao}>
                {ROTULO_PAPEL[opcao]}
              </option>
            ))}
          </select>
        </div>
        {papel !== acesso.papel && (
          <button
            type="button"
            className="botao"
            aria-disabled={ocupado}
            aria-label={`Salvar papel de ${nome}`}
            onClick={() => void alterar({ papel }, 'selecao')}
          >
            Salvar papel
          </button>
        )}
        {!acesso.ativo && (
          <button
            ref={alternar}
            type="button"
            className="botao botao-secundario"
            aria-disabled={ocupado}
            aria-label={`Ativar acesso de ${nome}`}
            onClick={() => void alterar({ ativo: true }, 'alternar')}
          >
            Ativar
          </button>
        )}
        {acesso.ativo && !confirmando && (
          <button
            ref={alternar}
            type="button"
            className="botao botao-secundario"
            aria-disabled={ocupado}
            aria-label={`Desativar acesso de ${nome}`}
            onClick={() => pedirConfirmacao(true)}
          >
            Desativar
          </button>
        )}
        {acesso.ativo && confirmando && (
          <>
            <button
              ref={confirmar}
              type="button"
              className="botao"
              aria-disabled={ocupado}
              aria-label={`Confirmar desativação de ${nome}`}
              onClick={() => void alterar({ ativo: false }, 'alternar')}
            >
              Confirmar desativação
            </button>
            <button
              type="button"
              className="botao botao-secundario"
              aria-label={`Cancelar desativação de ${nome}`}
              onClick={() => pedirConfirmacao(false)}
            >
              Cancelar
            </button>
          </>
        )}
      </div>
      {erro && (
        <p role="alert" className="erro-linha">
          {erro}
        </p>
      )}
    </li>
  );
}
