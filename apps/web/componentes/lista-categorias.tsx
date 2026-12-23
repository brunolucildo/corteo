'use client';

import type { CategoriaServico, MudancaCategoria, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { cliente } from '../sessao/cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { FiltrosLista } from './filtros-lista';
import { FormularioCategoria } from './formulario-categoria';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { LinhaCategoria } from './linha-categoria';
import { mensagemDaLinha } from './mensagem-erro';
import { contarPaginas, Paginacao } from './paginacao';
import { useCarga } from './usar-carga';
import { lerFiltros, urlDaLista } from './filtros';

const CAMINHO = '/area/categorias';
const ESTADOS = { todos: 'Todas', ativos: 'Ativas', inativos: 'Inativas' };

function CategoriasDaBarbearia({ barbearia }: { barbearia: Vinculo }) {
  const filtros = lerFiltros(useSearchParams());
  const { pagina, busca, estado } = filtros;
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const buscar = useCallback(
    () =>
      cliente.listarCategorias(barbeariaId, {
        pagina,
        estado,
        ...(busca === '' ? {} : { busca }),
      }),
    [barbeariaId, pagina, estado, busca],
  );
  const { carga, carregar, alterarDados } = useCarga(buscar, revalidar);

  /** Devolve a mensagem de erro para a linha, ou `null`. */
  async function alterar(
    categoria: CategoriaServico,
    mudanca: MudancaCategoria,
  ): Promise<string | null> {
    setOcupado(true);
    setAviso(null);
    const resultado = await cliente.alterarCategoria(barbeariaId, categoria.id, mudanca);
    let mensagem: string | null = null;
    if (resultado.ok) {
      const nova = resultado.dados;
      alterarDados((dados) => ({
        ...dados,
        itens: dados.itens.map((item) => (item.id === nova.id ? nova : item)),
      }));
      setAviso(
        mudanca.ativa === undefined
          ? `Categoria ${nova.nome} atualizada.`
          : `Categoria ${nova.nome} ${nova.ativa ? 'ativada' : 'desativada'}.`,
      );
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      setAviso('Essa categoria não existe mais. A lista foi atualizada.');
      await carregar();
    } else if (resultado.erro.tipo !== 'nao_autenticado') {
      mensagem = mensagemDaLinha(resultado.erro);
      if (resultado.erro.tipo === 'proibido') await revalidar();
    }
    setOcupado(false);
    return mensagem;
  }

  const filtrando = busca !== '' || estado !== 'todos';

  return (
    <>
      <p className="introducao">
        Categorias de serviço de {barbearia.barbeariaNome}. Nada é excluído: desative o que não usa.
      </p>
      <FormularioCategoria
        barbeariaId={barbeariaId}
        aoProibir={revalidar}
        aoCriar={async (categoria) => {
          setAviso(`Categoria ${categoria.nome} criada.`);
          await carregar(true);
        }}
      />
      <FiltrosLista
        rotulo="Filtrar categorias"
        caminho={CAMINHO}
        filtros={filtros}
        estados={ESTADOS}
      />
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      {carga.tipo === 'carregando' && <Carregando texto="Carregando categorias…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar as categorias"
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length === 0 && (
        <p className="cartao">
          {carga.dados.total > 0
            ? 'Nenhuma categoria nesta página.'
            : filtrando
              ? 'Nenhuma categoria encontrada com esses filtros.'
              : 'Nenhuma categoria cadastrada. Crie a primeira no formulário acima.'}
        </p>
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length > 0 && (
        <>
          <ul className="sessoes" aria-label="Categorias">
            {carga.dados.itens.map((categoria) => (
              <LinhaCategoria
                key={categoria.id}
                categoria={categoria}
                ocupado={ocupado}
                aoAlterar={alterar}
              />
            ))}
          </ul>
          <p className="acesso">
            <Link href="/area/servicos">Ver serviços</Link>
          </p>
        </>
      )}
      {carga.tipo === 'pronto' && (
        <Paginacao
          pagina={pagina}
          totalPaginas={contarPaginas(carga.dados)}
          rotulo="Paginação das categorias"
          hrefDe={(numero) => urlDaLista(CAMINHO, { ...filtros, pagina: numero })}
        />
      )}
    </>
  );
}

export function ListaCategorias() {
  return (
    <GuardaAdministrador titulo="Categorias" recurso="o cadastro de categorias">
      {(barbearia) => <CategoriasDaBarbearia barbearia={barbearia} />}
    </GuardaAdministrador>
  );
}
