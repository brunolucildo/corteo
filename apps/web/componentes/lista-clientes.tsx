'use client';

import type { Cliente, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { cliente as api } from '../sessao/cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { lerFiltros, urlDaLista } from './filtros';
import { FiltrosLista } from './filtros-lista';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { LinhaCliente } from './linha-cliente';
import { mensagemDaLinha } from './mensagem-erro';
import { contarPaginas, Paginacao } from './paginacao';
import { useCarga } from './usar-carga';

const CAMINHO = '/area/clientes';
const ESTADOS = { todos: 'Todos', ativos: 'Ativos', inativos: 'Inativos' };
const AVISOS: Record<string, string> = { criado: 'Cliente criado.' };

function ClientesDaBarbearia({ barbearia }: { barbearia: Vinculo }) {
  const parametros = useSearchParams();
  // A busca pode conter dado pessoal: fica só no estado, e o `busca` da URL é ignorado.
  const [busca, setBusca] = useState('');
  const filtros = { ...lerFiltros(parametros), busca: '' };
  const { pagina, estado } = filtros;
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
    () => api.listarClientes(barbeariaId, { pagina, estado, ...(busca === '' ? {} : { busca }) }),
    [barbeariaId, pagina, estado, busca],
  );
  const { carga, carregar, alterarDados } = useCarga(buscar, revalidar);
  const filtrando = busca !== '' || estado !== 'todos';

  /** Devolve a mensagem de erro para a linha, ou `null`. */
  async function alternar(alvo: Cliente, ativo: boolean): Promise<string | null> {
    setOcupado(true);
    setAviso(null);
    const resultado = await api.alterarCliente(barbeariaId, alvo.id, { ativo });
    let mensagem: string | null = null;
    if (resultado.ok) {
      const novo = resultado.dados;
      alterarDados((dados) => ({
        ...dados,
        itens: dados.itens.map((item) => (item.id === novo.id ? novo : item)),
      }));
      setAviso(`Cliente ${novo.nome} ${novo.ativo ? 'ativado' : 'desativado'}.`);
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      setAviso('Esse cliente não existe mais. A lista foi atualizada.');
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
        Clientes de {barbearia.barbeariaNome}. Nada é excluído: desative quem não é mais cliente.
      </p>
      <p className="filtros">
        <Link href={`${CAMINHO}/novo`}>Novo cliente</Link>
      </p>
      <FiltrosLista
        rotulo="Filtrar clientes"
        rotuloBusca="Buscar por nome, telefone ou e-mail"
        caminho={CAMINHO}
        filtros={{ ...filtros, busca }}
        estados={ESTADOS}
        aoBuscar={setBusca}
      />
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      {carga.tipo === 'carregando' && <Carregando texto="Carregando clientes…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar os clientes"
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length === 0 && (
        <div className="cartao">
          {carga.dados.total > 0 ? (
            <p>Nenhum cliente nesta página.</p>
          ) : filtrando ? (
            <>
              <h2>Nada encontrado</h2>
              <p>Ajuste a busca ou o estado, ou limpe os filtros.</p>
            </>
          ) : (
            <>
              <h2>Nenhum cliente</h2>
              <p>
                <Link href={`${CAMINHO}/novo`}>Cadastrar o primeiro cliente</Link>
              </p>
            </>
          )}
        </div>
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length > 0 && (
        <ul className="sessoes" aria-label="Clientes">
          {carga.dados.itens.map((item) => (
            <LinhaCliente key={item.id} cliente={item} ocupado={ocupado} aoAlternar={alternar} />
          ))}
        </ul>
      )}
      {carga.tipo === 'pronto' && (
        <Paginacao
          pagina={pagina}
          totalPaginas={contarPaginas(carga.dados)}
          rotulo="Paginação dos clientes"
          hrefDe={(numero) => urlDaLista(CAMINHO, { ...filtros, pagina: numero })}
        />
      )}
    </>
  );
}

export function ListaClientes() {
  return (
    <GuardaAdministrador titulo="Clientes" recurso="o cadastro de clientes">
      {(barbearia) => <ClientesDaBarbearia barbearia={barbearia} />}
    </GuardaAdministrador>
  );
}
