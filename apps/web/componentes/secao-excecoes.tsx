'use client';

import type { AgendamentoNoAviso, ConsultaExcecoes, Resultado } from '@corteo/cliente-api';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { AvisoAfetados } from './aviso-afetados';
import { Carregando, ErroDeCarga } from './estados-carga';
import { mensagemDaLinha } from './mensagem-erro';
import { contarPaginas, lerPagina, Paginacao } from './paginacao';
import { LinhaExcecao } from './linha-excecao';
import { useCarga } from './usar-carga';

const PERIODOS = { atuais: 'Atuais e futuros', passados: 'Passados', todos: 'Todos' } as const;
type Periodo = keyof typeof PERIODOS;

interface Pagina<T> {
  itens: T[];
  total: number;
  tamanho: number;
}

export interface ControlesDaEdicao {
  /** Nome acessível do registro, ex.: "folga de 10/01/2027". */
  alvo: string;
  aoSalvar: (aviso: string) => void;
  aoCancelar: () => void;
  aoSumir: () => void;
}

interface Propriedades<T> {
  chave: 'folgas' | 'ausencias' | 'bloqueios';
  titulo: string;
  vazio: { atuais: string; outros: string };
  removido: string;
  listar: (consulta: ConsultaExcecoes) => Promise<Resultado<Pagina<T>>>;
  remover: (id: string) => Promise<Resultado<null>>;
  descrever: (item: T) => { principal: string; detalhe?: string | null; alvo: string };
  formulario: (aoCriar: (aviso: string, afetados: AgendamentoNoAviso[]) => void) => ReactNode;
  edicao: (item: T, controles: ControlesDaEdicao) => ReactNode;
  aoProibir: () => Promise<void>;
  aoGravar: () => void;
}

/** Uma lista de exceções: cadastro, edição na linha, remoção confirmada, período e página na URL. */
export function SecaoExcecoes<T extends { id: string }>(propriedades: Propriedades<T>) {
  const { chave, titulo, vazio, removido, listar, remover, descrever } = propriedades;
  const { formulario, edicao, aoProibir, aoGravar } = propriedades;
  const roteador = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  const pedido = parametros.get(`${chave}Periodo`);
  const periodo: Periodo = pedido === 'passados' || pedido === 'todos' ? pedido : 'atuais';
  const pagina = lerPagina(parametros.get(`${chave}Pagina`));
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [afetados, setAfetados] = useState<AgendamentoNoAviso[]>([]);
  const cabecalho = useRef<HTMLHeadingElement>(null);

  // `listar` é recriada a cada renderização; a ref mantém `buscar` estável.
  const listarAtual = useRef(listar);
  listarAtual.current = listar;
  const buscar = useCallback(() => listarAtual.current({ pagina, periodo }), [pagina, periodo]);
  const { carga, carregar } = useCarga(buscar, aoProibir);

  function urlCom(novoPeriodo: Periodo, novaPagina: number): string {
    const novos = new URLSearchParams(parametros);
    if (novoPeriodo === 'atuais') novos.delete(`${chave}Periodo`);
    else novos.set(`${chave}Periodo`, novoPeriodo);
    if (novaPagina > 1) novos.set(`${chave}Pagina`, String(novaPagina));
    else novos.delete(`${chave}Pagina`);
    const consulta = novos.toString();
    return consulta === '' ? caminho : `${caminho}?${consulta}`;
  }

  function gravado(mensagem: string, novosAfetados: AgendamentoNoAviso[] = []) {
    setAviso(mensagem);
    setAfetados(novosAfetados);
    void carregar(true);
    aoGravar();
  }

  /**
   * Depois de editar, a linha pode mudar de lugar ou sair do recorte: recarrega e devolve o foco a
   * "Editar" dela ou, se ela saiu, ao título da seção.
   */
  async function alterado(id: string, mensagem: string) {
    setAviso(mensagem);
    aoGravar();
    await carregar(true);
    requestAnimationFrame(() => {
      const secao = cabecalho.current?.parentElement;
      const editar = secao?.querySelector<HTMLElement>(`[data-editar="${id}"]`);
      (editar ?? cabecalho.current)?.focus();
    });
  }

  /** Devolve a mensagem de erro para a linha, ou `null`. */
  async function excluir(id: string): Promise<string | null> {
    setOcupado(true);
    setAviso(null);
    const resultado = await remover(id);
    let mensagem: string | null = null;
    if (resultado.ok) {
      gravado(removido);
      cabecalho.current?.focus();
    } else if (resultado.erro.tipo === 'nao_encontrado') {
      gravado('Esse registro não existe mais. A lista foi atualizada.');
      cabecalho.current?.focus();
    } else if (resultado.erro.tipo !== 'nao_autenticado') {
      mensagem = mensagemDaLinha(resultado.erro);
      if (resultado.erro.tipo === 'proibido') await aoProibir();
    }
    setOcupado(false);
    return mensagem;
  }

  return (
    <section className="secao-horarios" aria-labelledby={`titulo-${chave}`}>
      <h2 ref={cabecalho} id={`titulo-${chave}`} className="titulo-secundario" tabIndex={-1}>
        {titulo}
      </h2>
      {formulario(gravado)}
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      <AvisoAfetados itens={afetados} />
      <div className="campo">
        <label htmlFor={`periodo-${chave}`}>Período de {titulo.toLowerCase()}</label>
        <select
          id={`periodo-${chave}`}
          name={`periodo-${chave}`}
          value={periodo}
          onChange={(e) => {
            setAviso(null);
            roteador.replace(urlCom(e.target.value as Periodo, 1), { scroll: false });
          }}
        >
          {Object.entries(PERIODOS).map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </select>
      </div>
      {carga.tipo === 'carregando' && <Carregando texto={`Carregando ${titulo.toLowerCase()}…`} />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo={`Não foi possível carregar ${titulo.toLowerCase()}`}
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length === 0 && (
        <div className="cartao">
          <p>
            {carga.dados.total > 0
              ? 'Nada nesta página.'
              : vazio[periodo === 'atuais' ? 'atuais' : 'outros']}
          </p>
        </div>
      )}
      {carga.tipo === 'pronto' && carga.dados.itens.length > 0 && (
        <ul className="sessoes" aria-label={titulo}>
          {carga.dados.itens.map((item) => {
            const { principal, detalhe, alvo } = descrever(item);
            return (
              <LinhaExcecao
                key={item.id}
                id={item.id}
                principal={principal}
                detalhe={detalhe}
                alvo={alvo}
                ocupado={ocupado}
                aoRemover={() => excluir(item.id)}
                edicao={(fechar) =>
                  edicao(item, {
                    alvo,
                    aoCancelar: fechar,
                    aoSalvar: (mensagem) => {
                      fechar();
                      void alterado(item.id, mensagem);
                    },
                    aoSumir: () => {
                      gravado('Esse registro não existe mais. A lista foi atualizada.');
                      cabecalho.current?.focus();
                    },
                  })
                }
              />
            );
          })}
        </ul>
      )}
      {carga.tipo === 'pronto' && (
        <Paginacao
          pagina={pagina}
          totalPaginas={contarPaginas(carga.dados)}
          rotulo={`Paginação de ${titulo.toLowerCase()}`}
          hrefDe={(numero) => urlCom(periodo, numero)}
        />
      )}
    </section>
  );
}
