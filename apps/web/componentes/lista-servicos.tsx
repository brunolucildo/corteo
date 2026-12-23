'use client';

import type { Servico, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { cliente } from '../sessao/cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { lerFiltros, urlDaLista } from './filtros';
import { FiltrosLista } from './filtros-lista';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { LinhaServico } from './linha-servico';
import { mensagemDaLinha } from './mensagem-erro';
import { contarPaginas, Paginacao } from './paginacao';
import { useCarga } from './usar-carga';
import { useCategorias } from './usar-categorias';

const CAMINHO = '/area/servicos';
const ESTADOS = { todos: 'Todos', ativos: 'Ativos', inativos: 'Inativos' };
const AVISOS: Record<string, string> = {
  criado: 'Serviço criado.',
  alterado: 'Serviço atualizado.',
};

function ServicosDaBarbearia({ barbearia }: { barbearia: Vinculo }) {
  const parametros = useSearchParams();
  const filtros = lerFiltros(parametros);
  const { pagina, busca, estado, categoriaId } = filtros;
  const motivo = parametros.get('aviso');
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  // A região de status já existe quando o texto entra, para ser anunciado.
  useEffect(() => {
    if (motivo) setAviso(AVISOS[motivo] ?? null);
  }, [motivo]);

  const buscar = useCallback(
    () =>
      cliente.listarServicos(barbeariaId, {
        pagina,
        estado,
        ...(busca === '' ? {} : { busca }),
        ...(categoriaId === '' ? {} : { categoriaId }),
      }),
    [barbeariaId, pagina, estado, busca, categoriaId],
  );
  const { carga, carregar, alterarDados } = useCarga(buscar, revalidar);
  const { carga: categorias } = useCategorias(barbeariaId, 'todos', revalidar);
  const opcoes = categorias.tipo === 'pronto' ? categorias.dados.itens : [];
  const semCategoria = categorias.tipo === 'pronto' && categorias.dados.total === 0;
  const filtrando = busca !== '' || categoriaId !== '' || estado !== 'todos';

  /** Devolve a mensagem de erro para a linha, ou `null`. */
  async function alternar(servico: Servico, ativo: boolean): Promise<string | null> {
    setOcupado(true);
    setAviso(null);
    const resultado = await cliente.alterarServico(barbeariaId, servico.id, { ativo });
    let mensagem: string | null = null;
    if (resultado.ok) {
      const novo = resultado.dados;
      alterarDados((dados) => ({
        ...dados,
        itens: dados.itens.map((item) => (item.id === novo.id ? novo : item)),
      }));
      setAviso(`Serviço ${novo.nome} ${novo.ativo ? 'ativado' : 'desativado'}.`);
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      setAviso('Esse serviço não existe mais. A lista foi atualizada.');
      await carregar();
    } else if (resultado.erro.tipo !== 'nao_autenticado') {
      mensagem = mensagemDaLinha(resultado.erro);
      if (resultado.erro.tipo === 'proibido') await revalidar();
    }
    setOcupado(false);
    return mensagem;
  }

  return (
    <>
      <p className="introducao">
        Serviços de {barbearia.barbeariaNome}. Nada é excluído: desative o que não oferece mais.
      </p>
      <p className="filtros">
        <Link href={`${CAMINHO}/novo`}>Novo serviço</Link>
      </p>
      <FiltrosLista
        rotulo="Filtrar serviços"
        caminho={CAMINHO}
        filtros={filtros}
        estados={ESTADOS}
        categorias={opcoes}
      />
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      {carga.tipo === 'carregando' && <Carregando texto="Carregando serviços…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar os serviços"
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length === 0 && (
        <div className="cartao">
          {carga.dados.total > 0 ? (
            <p>Nenhum serviço nesta página.</p>
          ) : filtrando ? (
            <p>Nenhum serviço encontrado com esses filtros.</p>
          ) : (
            <>
              <h2>Nenhum serviço cadastrado</h2>
              {semCategoria ? (
                <>
                  <p>Crie uma categoria primeiro.</p>
                  <p>
                    <Link href="/area/categorias">Ir para Categorias</Link>
                  </p>
                </>
              ) : (
                <p>
                  <Link href={`${CAMINHO}/novo`}>Cadastrar o primeiro serviço</Link>
                </p>
              )}
            </>
          )}
        </div>
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length > 0 && (
        <ul className="sessoes" aria-label="Serviços">
          {carga.dados.itens.map((servico) => (
            <LinhaServico
              key={servico.id}
              servico={servico}
              ocupado={ocupado}
              aoAlternar={alternar}
            />
          ))}
        </ul>
      )}
      {carga.tipo === 'pronto' && (
        <Paginacao
          pagina={pagina}
          totalPaginas={contarPaginas(carga.dados)}
          rotulo="Paginação dos serviços"
          hrefDe={(numero) => urlDaLista(CAMINHO, { ...filtros, pagina: numero })}
        />
      )}
    </>
  );
}

export function ListaServicos() {
  return (
    <GuardaAdministrador titulo="Serviços" recurso="o cadastro de serviços">
      {(barbearia) => <ServicosDaBarbearia barbearia={barbearia} />}
    </GuardaAdministrador>
  );
}
