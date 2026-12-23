'use client';

import type { Acesso, MudancaAcesso, PaginaAcessos, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { EstadoBarbearias } from './estado-barbearias';
import { LinhaAcesso } from './linha-acesso';
import { ROTULO_PAPEL } from './papeis';

const ULTIMO_ADMINISTRADOR =
  'A barbearia precisa de pelo menos um administrador ativo. Promova outra pessoa antes de alterar este acesso.';

type Estado = { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'pronto'; dados: PaginaAcessos };

function lerPagina(valor: string | null): number {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= 1 && numero <= 1_000_000 ? numero : 1;
}

function descreverMudanca(acesso: Acesso, mudanca: MudancaAcesso): string {
  if (mudanca.papel) {
    return `Papel de ${acesso.nome} alterado para ${ROTULO_PAPEL[mudanca.papel]}.`;
  }
  return `Acesso de ${acesso.nome} ${acesso.ativo ? 'ativado' : 'desativado'}.`;
}

function AcessosDaBarbearia({ barbearia }: { barbearia: Vinculo }) {
  const roteador = useRouter();
  const pagina = lerPagina(useSearchParams().get('pagina'));
  const { recarregar } = useBarbearia();
  const { barbeariaId } = barbearia;
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const pedido = useRef(0);

  /** Revalida o próprio vínculo (403 ou mudança no próprio acesso). */
  const revalidar = useCallback(async () => {
    const vinculos = await recarregar();
    if (vinculos && !vinculos.some((v) => v.barbeariaId === barbeariaId)) {
      roteador.replace('/area');
    }
  }, [barbeariaId, recarregar, roteador]);

  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    setEstado({ tipo: 'carregando' });
    const resultado = await cliente.listarAcessos(barbeariaId, pagina);
    if (meu !== pedido.current) return;
    if (resultado.ok) setEstado({ tipo: 'pronto', dados: resultado.dados });
    else if (resultado.erro.tipo !== 'nao_autenticado') {
      setEstado({ tipo: 'erro' });
      if (resultado.erro.tipo === 'proibido') await revalidar();
    }
  }, [barbeariaId, pagina, revalidar]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function alterar(acesso: Acesso, mudanca: MudancaAcesso): Promise<string | null> {
    setOcupado(true);
    setAviso(null);
    const resultado = await cliente.alterarAcesso(barbeariaId, acesso.id, mudanca);
    let mensagem: string | null = null;
    if (resultado.ok) {
      const novo = resultado.dados;
      setEstado((atual) =>
        atual.tipo === 'pronto'
          ? {
              tipo: 'pronto',
              dados: {
                ...atual.dados,
                itens: atual.dados.itens.map((item) => (item.id === novo.id ? novo : item)),
              },
            }
          : atual,
      );
      setAviso(descreverMudanca(novo, mudanca));
      // A alteração pode ter sido no próprio acesso: o papel e o menu precisam acompanhar.
      await revalidar();
    } else if (resultado.erro.tipo === 'conflito') {
      mensagem = ULTIMO_ADMINISTRADOR;
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      setAviso('Esse acesso não existe mais. A lista foi atualizada.');
      await carregar();
    } else if (resultado.erro.tipo !== 'nao_autenticado') {
      mensagem = mensagemGeral(resultado.erro);
      if (resultado.erro.tipo === 'proibido') await revalidar();
    }
    setOcupado(false);
    return mensagem;
  }

  const totalPaginas =
    estado.tipo === 'pronto'
      ? Math.max(1, Math.ceil(estado.dados.total / estado.dados.tamanho))
      : 1;

  return (
    <>
      <p className="introducao">
        Quem tem acesso a {barbearia.barbeariaNome}. Desativar um acesso vale imediatamente.
      </p>
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      {estado.tipo === 'carregando' && (
        <p role="status" className="cartao">
          Carregando acessos…
        </p>
      )}
      {estado.tipo === 'erro' && (
        <div role="alert" className="cartao cartao-erro">
          <h2>Não foi possível carregar os acessos</h2>
          <p>Tente novamente em instantes.</p>
          <button type="button" className="botao" onClick={() => void carregar()}>
            Tentar novamente
          </button>
        </div>
      )}
      {estado.tipo === 'pronto' && estado.dados.itens.length === 0 && (
        <p className="cartao">
          {estado.dados.total === 0 ? 'Nenhum acesso.' : 'Nenhum acesso nesta página.'}
        </p>
      )}
      {estado.tipo === 'pronto' && estado.dados.itens.length > 0 && (
        <ul className="sessoes" aria-label="Acessos">
          {estado.dados.itens.map((acesso) => (
            <LinhaAcesso key={acesso.id} acesso={acesso} ocupado={ocupado} aoAlterar={alterar} />
          ))}
        </ul>
      )}
      {estado.tipo === 'pronto' && (totalPaginas > 1 || pagina > 1) && (
        <nav className="paginacao" aria-label="Paginação dos acessos">
          {pagina > 1 ? (
            <Link href={`/area/acessos?pagina=${Math.min(pagina - 1, totalPaginas)}`}>
              Página anterior
            </Link>
          ) : (
            <span />
          )}
          <p>
            Página {pagina} de {totalPaginas}
          </p>
          {pagina < totalPaginas ? (
            <Link href={`/area/acessos?pagina=${pagina + 1}`}>Próxima página</Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

export function ListaAcessos() {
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
    <main id="conteudo" className="principal">
      <h1>Acessos</h1>
      <EstadoBarbearias />
      {selecionada &&
        (selecionada.papel === 'administrador' ? (
          <AcessosDaBarbearia key={selecionada.barbeariaId} barbearia={selecionada} />
        ) : (
          <div role="alert" className="cartao cartao-erro">
            <h2>Acesso restrito</h2>
            <p>Só administradores veem os acessos de {selecionada.barbeariaNome}.</p>
            <p>
              <Link href="/area">Voltar para Minha conta</Link>
            </p>
          </div>
        ))}
    </main>
  );
}
