import { RequisicaoInvalidaException, type ErroCampo } from './requisicao-invalida.js';

/** Paginação por página e tamanho (API.md §3). */
export const TAMANHO_PAGINA_PADRAO = 20;
export const TAMANHO_PAGINA_MAXIMO = 100;
const PAGINA_MAXIMA = 1_000_000;

export interface Paginacao {
  pagina: number;
  tamanho: number;
}

function inteiro(valor: unknown, padrao: number, maximo: number): number | undefined {
  if (valor === undefined) return padrao;
  if (typeof valor !== 'string' || !/^\d+$/.test(valor)) return undefined;
  const numero = Number(valor);
  return numero >= 1 && numero <= maximo ? numero : undefined;
}

/** Lê `?pagina=&tamanho=`; valor inválido é 400 com erro por campo (nada é ajustado em silêncio). */
export function lerPaginacao(consulta: Record<string, unknown>): Paginacao {
  const pagina = inteiro(consulta['pagina'], 1, PAGINA_MAXIMA);
  const tamanho = inteiro(consulta['tamanho'], TAMANHO_PAGINA_PADRAO, TAMANHO_PAGINA_MAXIMO);
  const erros: ErroCampo[] = [];
  if (pagina === undefined) erros.push({ campo: 'pagina', mensagem: 'Página inválida.' });
  if (tamanho === undefined) {
    erros.push({
      campo: 'tamanho',
      mensagem: `Tamanho deve ser de 1 a ${TAMANHO_PAGINA_MAXIMO}.`,
    });
  }
  if (pagina === undefined || tamanho === undefined) throw new RequisicaoInvalidaException(erros);
  return { pagina, tamanho };
}
