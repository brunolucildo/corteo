'use client';

import type { Sessao } from '@corteo/cliente-api';
import { useCallback, useEffect, useState } from 'react';
import { cliente } from '../sessao/cliente';

type Estado = { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'pronto'; sessoes: Sessao[] };

const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

export function ListaSessoes() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [encerrando, setEncerrando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setEstado({ tipo: 'carregando' });
    const resultado = await cliente.listarSessoes();
    if (resultado.ok) setEstado({ tipo: 'pronto', sessoes: resultado.dados });
    // Sessão perdida: o aviso global já leva ao login; o resto é falha de rede/servidor.
    else if (resultado.erro.tipo !== 'nao_autenticado') setEstado({ tipo: 'erro' });
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function encerrar(sessao: Sessao) {
    if (encerrando) return;
    setEncerrando(sessao.id);
    setAviso(null);
    const resultado = await cliente.encerrarSessao(sessao.id);
    setEncerrando(null);
    if (resultado.ok || resultado.erro.tipo === 'nao_encontrado') {
      setAviso(`Sessão "${sessao.agente}" encerrada.`);
      await carregar();
    } else if (resultado.erro.tipo !== 'nao_autenticado') {
      setAviso('Não foi possível encerrar a sessão. Tente novamente.');
    }
  }

  return (
    <main id="conteudo" className="principal">
      <h1>Sessões</h1>
      <p className="introducao">
        Dispositivos e navegadores com acesso à sua conta. Encerre os que você não reconhece.
      </p>
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      {estado.tipo === 'carregando' && (
        <p role="status" className="cartao">
          Carregando sessões…
        </p>
      )}
      {estado.tipo === 'erro' && (
        <div role="alert" className="cartao cartao-erro">
          <h2>Não foi possível carregar as sessões</h2>
          <p>Tente novamente em instantes.</p>
          <button type="button" className="botao" onClick={() => void carregar()}>
            Tentar novamente
          </button>
        </div>
      )}
      {estado.tipo === 'pronto' && estado.sessoes.length === 0 && (
        <p className="cartao">Nenhuma sessão ativa.</p>
      )}
      {estado.tipo === 'pronto' && estado.sessoes.length > 0 && (
        <ul className="sessoes" aria-label="Sessões ativas">
          {estado.sessoes.map((sessao) => (
            <li key={sessao.id} className="sessao" data-atual={sessao.atual}>
              <div>
                <p className="sessao-agente">
                  {sessao.agente}
                  {sessao.atual && <span className="selo">Esta sessão</span>}
                </p>
                <p className="sessao-data">
                  Iniciada em{' '}
                  <time dateTime={sessao.criadaEm}>
                    {formatoData.format(new Date(sessao.criadaEm))}
                  </time>
                </p>
              </div>
              {!sessao.atual && (
                <button
                  type="button"
                  className="botao botao-secundario"
                  aria-disabled={encerrando !== null}
                  aria-label={`Encerrar sessão ${sessao.agente}`}
                  onClick={() => void encerrar(sessao)}
                >
                  Encerrar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
