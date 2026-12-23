'use client';

import type { ContaAtual } from '@corteo/cliente-api';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { cliente } from './cliente';

type EstadoSessao =
  { tipo: 'carregando' } | { tipo: 'indisponivel' } | { tipo: 'autenticada'; conta: ContaAtual };

const ContextoConta = createContext<ContaAtual | null>(null);

/** Conta autenticada; só existe dentro de `ProtecaoArea`, que não renderiza filhos sem sessão. */
export function useConta(): ContaAtual {
  const conta = useContext(ContextoConta);
  if (!conta) throw new Error('useConta fora de ProtecaoArea');
  return conta;
}

const LINKS = [
  { href: '/area', rotulo: 'Minha conta' },
  { href: '/area/sessoes', rotulo: 'Sessões' },
] as const;

/**
 * Protege a área: ao carregar (ou recarregar) renova o acesso pelo cookie; sem sessão, vai ao login.
 * O token fica só em memória, então cada carregamento completo passa por aqui.
 */
export function ProtecaoArea({ children }: { children: ReactNode }) {
  const roteador = useRouter();
  const caminho = usePathname();
  const [estado, setEstado] = useState<EstadoSessao>({ tipo: 'carregando' });
  const [saindo, setSaindo] = useState(false);
  const [erroSair, setErroSair] = useState(false);

  const carregar = useCallback(async () => {
    setEstado({ tipo: 'carregando' });
    const situacao = await cliente.restaurarSessao();
    if (situacao === 'anonima') {
      roteador.replace('/entrar');
      return;
    }
    if (situacao === 'indisponivel') {
      setEstado({ tipo: 'indisponivel' });
      return;
    }
    const resultado = await cliente.obterConta();
    if (resultado.ok) setEstado({ tipo: 'autenticada', conta: resultado.dados });
    else if (resultado.erro.tipo !== 'nao_autenticado') setEstado({ tipo: 'indisponivel' });
  }, [roteador]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Refresh recusado no meio do uso (sessão encerrada em outro lugar, expirada): volta ao login.
  useEffect(
    () => cliente.aoPerderSessao(() => roteador.replace('/entrar?motivo=sessao')),
    [roteador],
  );

  async function sair() {
    if (saindo) return;
    setSaindo(true);
    setErroSair(false);
    const resultado = await cliente.sair();
    if (!resultado.ok) {
      // Não redireciona nem anuncia a saída: a sessão pode seguir ativa no servidor.
      setErroSair(true);
      setSaindo(false);
      return;
    }
    roteador.replace('/entrar?motivo=saiu');
  }

  if (estado.tipo !== 'autenticada') {
    return (
      <main id="conteudo" className="principal">
        <div role="status" aria-live="polite" className="cartao">
          {estado.tipo === 'carregando' ? (
            <p>Carregando sua sessão…</p>
          ) : (
            <>
              <h1 className="titulo-secundario">Não foi possível abrir a área</h1>
              <p>Não foi possível falar com o servidor. Tente novamente em instantes.</p>
              <button type="button" className="botao" onClick={() => void carregar()}>
                Tentar novamente
              </button>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <ContextoConta.Provider value={estado.conta}>
      <div>
        <nav className="menu-area" aria-label="Área da conta">
          <ul>
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} aria-current={caminho === link.href ? 'page' : undefined}>
                  {link.rotulo}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="botao botao-secundario"
            aria-disabled={saindo}
            onClick={() => void sair()}
          >
            Sair
          </button>
        </nav>
        {erroSair ? (
          <div role="alert" className="cartao">
            <p>Não foi possível encerrar a sessão. Você continua conectado.</p>
            <button type="button" className="botao" onClick={() => void sair()}>
              Tentar novamente
            </button>
          </div>
        ) : null}
        {children}
      </div>
    </ContextoConta.Provider>
  );
}
