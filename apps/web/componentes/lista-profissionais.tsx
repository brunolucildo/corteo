'use client';

import type { Profissional, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { cliente } from '../sessao/cliente';
import { nomeDoServico } from './dados-profissional';
import { Carregando, ErroDeCarga } from './estados-carga';
import { lerFiltros, urlDaLista } from './filtros';
import { FiltrosLista } from './filtros-lista';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { LinhaProfissional } from './linha-profissional';
import { mensagemDaLinha } from './mensagem-erro';
import { contarPaginas, Paginacao } from './paginacao';
import { useCarga } from './usar-carga';
import { useTodosServicos } from './usar-servicos';

const CAMINHO = '/area/profissionais';
const ESTADOS = { todos: 'Todos', ativos: 'Ativos', inativos: 'Inativos' };
const AVISOS: Record<string, string> = {
  criado: 'Profissional criado.',
  alterado: 'Profissional atualizado.',
};

function ProfissionaisDaBarbearia({ barbearia }: { barbearia: Vinculo }) {
  const parametros = useSearchParams();
  const filtros = lerFiltros(parametros);
  const { pagina, busca, estado, servicoId } = filtros;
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
      cliente.listarProfissionais(barbeariaId, {
        pagina,
        estado,
        ...(busca === '' ? {} : { busca }),
        ...(servicoId === '' ? {} : { servicoId }),
      }),
    [barbeariaId, pagina, estado, busca, servicoId],
  );
  const { carga, carregar, alterarDados } = useCarga(buscar, revalidar);
  const { carga: servicos } = useTodosServicos(barbeariaId, 'todos', revalidar);
  const opcoes =
    servicos.tipo === 'pronto'
      ? servicos.dados.map((servico) => ({ id: servico.id, nome: nomeDoServico(servico) }))
      : [];
  const filtrando = busca !== '' || servicoId !== '' || estado !== 'todos';

  /** Devolve a mensagem de erro para a linha, ou `null`. */
  async function alternar(profissional: Profissional, ativo: boolean): Promise<string | null> {
    setOcupado(true);
    setAviso(null);
    const resultado = await cliente.alterarProfissional(barbeariaId, profissional.id, { ativo });
    let mensagem: string | null = null;
    if (resultado.ok) {
      const novo = resultado.dados;
      alterarDados((dados) => ({
        ...dados,
        itens: dados.itens.map((item) => (item.id === novo.id ? novo : item)),
      }));
      setAviso(`Profissional ${novo.nomeExibicao} ${novo.ativo ? 'ativado' : 'desativado'}.`);
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      setAviso('Esse profissional não existe mais. A lista foi atualizada.');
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
        Profissionais de {barbearia.barbeariaNome}. Desativar não apaga o cadastro nem tira o acesso
        da conta associada.
      </p>
      <p className="filtros">
        <Link href={`${CAMINHO}/novo`}>Novo profissional</Link>
      </p>
      <FiltrosLista
        rotulo="Filtrar profissionais"
        caminho={CAMINHO}
        filtros={filtros}
        estados={ESTADOS}
        servicos={opcoes}
      />
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      {carga.tipo === 'carregando' && <Carregando texto="Carregando profissionais…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar os profissionais"
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length === 0 && (
        <div className="cartao">
          {carga.dados.total > 0 ? (
            <p>Nenhum profissional nesta página.</p>
          ) : filtrando ? (
            <p>Nenhum profissional encontrado com esses filtros.</p>
          ) : (
            <>
              <h2>Nenhum profissional</h2>
              <p>
                <Link href={`${CAMINHO}/novo`}>Cadastrar o primeiro profissional</Link>
              </p>
            </>
          )}
        </div>
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length > 0 && (
        <ul className="sessoes" aria-label="Profissionais">
          {carga.dados.itens.map((profissional) => (
            <LinhaProfissional
              key={profissional.id}
              profissional={profissional}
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
          rotulo="Paginação dos profissionais"
          hrefDe={(numero) => urlDaLista(CAMINHO, { ...filtros, pagina: numero })}
        />
      )}
    </>
  );
}

export function ListaProfissionais() {
  return (
    <GuardaAdministrador titulo="Profissionais" recurso="o cadastro de profissionais">
      {(barbearia) => <ProfissionaisDaBarbearia barbearia={barbearia} />}
    </GuardaAdministrador>
  );
}
