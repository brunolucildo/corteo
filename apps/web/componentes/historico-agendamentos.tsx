'use client';

import type { PaginaAgendamentos, Resultado } from '@corteo/cliente-api';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { cliente } from '../sessao/cliente';
import {
  dataHora,
  local,
  nomeDoStatus,
  nomesDosServicos,
  urlDaAgenda,
} from './agenda/dados-agenda';
import { Carregando, ErroDeCarga } from './estados-carga';
import { contarPaginas, lerPagina, Paginacao } from './paginacao';
import { useCarga } from './usar-carga';

const TAMANHO = 10;

interface Propriedades {
  barbeariaId: string;
  /** De um cliente ou de um profissional. */
  filtro: { clienteId: string } | { profissionalId: string };
  aoProibir: () => Promise<void>;
}

/** Histórico paginado, do mais recente (R10). Inclui cancelados. */
export function HistoricoAgendamentos({ barbeariaId, filtro, aoProibir }: Propriedades) {
  const caminho = usePathname();
  const pagina = lerPagina(useSearchParams().get('historicoPagina'));
  const chave = 'clienteId' in filtro ? 'clienteId' : 'profissionalId';
  const id = 'clienteId' in filtro ? filtro.clienteId : filtro.profissionalId;

  const buscar = useCallback(async (): Promise<
    Resultado<{ lista: PaginaAgendamentos; fuso: string }>
  > => {
    const [lista, mes] = await Promise.all([
      cliente.listarAgendamentos(barbeariaId, {
        [chave]: id,
        ordenar: '-inicio',
        pagina,
        tamanho: TAMANHO,
      }),
      // A lista não traz o fuso; a contagem do mês é a leitura leve que o informa.
      cliente.contarAgendamentosPorDia(barbeariaId, {}),
    ]);
    if (!lista.ok) return lista;
    if (!mes.ok) return mes;
    return { ok: true, dados: { lista: lista.dados, fuso: mes.dados.fuso } };
  }, [barbeariaId, chave, id, pagina]);
  const { carga, carregar } = useCarga(buscar, aoProibir);

  return (
    <section className="secao-horarios secao-conta" aria-labelledby="titulo-historico">
      <h2 id="titulo-historico" className="titulo-secundario">
        Histórico de agendamentos
      </h2>
      {carga.tipo === 'carregando' && <Carregando texto="Carregando o histórico…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar o histórico"
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && carga.dados.lista.itens.length === 0 && (
        <div className="cartao">
          <p>{carga.dados.lista.total > 0 ? 'Nada nesta página.' : 'Nenhum agendamento ainda.'}</p>
        </div>
      )}
      {carga.tipo === 'pronto' && carga.dados.lista.itens.length > 0 && (
        <ul className="sessoes" aria-label="Histórico de agendamentos">
          {carga.dados.lista.itens.map((item) => (
            <li key={item.id} className="sessao">
              <div>
                <p className="sessao-agente">
                  <Link
                    href={urlDaAgenda({
                      data: local(item.inicio, carga.dados.fuso).data,
                      agendamento: item.id,
                    })}
                  >
                    {dataHora(item.inicio, carga.dados.fuso)}
                  </Link>
                  <span className="selo">{nomeDoStatus(item.status)}</span>
                </p>
                <p>
                  {nomesDosServicos(item.itens)} ·{' '}
                  {chave === 'clienteId' ? item.profissional.nome : item.cliente.nome}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {carga.tipo === 'pronto' && (
        <Paginacao
          pagina={pagina}
          totalPaginas={contarPaginas(carga.dados.lista)}
          rotulo="Paginação do histórico"
          hrefDe={(numero) => `${caminho}?historicoPagina=${numero}`}
        />
      )}
    </section>
  );
}
