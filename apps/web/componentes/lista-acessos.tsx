'use client';

import type { Acesso, MudancaAcesso, PaginaAcessos, Vinculo } from '@corteo/cliente-api';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { LinhaAcesso } from './linha-acesso';
import { contarPaginas, lerPagina, Paginacao } from './paginacao';
import { ROTULO_PAPEL } from './papeis';

const ULTIMO_ADMINISTRADOR =
  'A barbearia precisa de pelo menos um administrador ativo. Promova outra pessoa antes de alterar este acesso.';

type Estado = { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'pronto'; dados: PaginaAcessos };

function descreverMudanca(acesso: Acesso, mudanca: MudancaAcesso): string {
  if (mudanca.papel) {
    return `Papel de ${acesso.nome} alterado para ${ROTULO_PAPEL[mudanca.papel]}.`;
  }
  return `Acesso de ${acesso.nome} ${acesso.ativo ? 'ativado' : 'desativado'}.`;
}

function AcessosDaBarbearia({ barbearia }: { barbearia: Vinculo }) {
  const pagina = lerPagina(useSearchParams().get('pagina'));
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const pedido = useRef(0);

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

  const totalPaginas = estado.tipo === 'pronto' ? contarPaginas(estado.dados) : 1;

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
      {estado.tipo === 'pronto' && (
        <Paginacao
          pagina={pagina}
          totalPaginas={totalPaginas}
          rotulo="Paginação dos acessos"
          hrefDe={(numero) => `/area/acessos?pagina=${numero}`}
        />
      )}
    </>
  );
}

export function ListaAcessos() {
  return (
    <GuardaAdministrador titulo="Acessos" recurso="os acessos">
      {(barbearia) => <AcessosDaBarbearia barbearia={barbearia} />}
    </GuardaAdministrador>
  );
}
