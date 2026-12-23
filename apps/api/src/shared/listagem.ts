import { lerPaginacao, type Paginacao } from './paginacao.js';
import { RequisicaoInvalidaException, type ErroCampo } from './requisicao-invalida.js';
import { ehUuid } from './uuid.js';

/** Convenção de lista: busca, estado e ordenação somados à paginação (API.md §3). */
export const ESTADOS = ['ativos', 'inativos', 'todos'] as const;
export type Estado = (typeof ESTADOS)[number];
export const TAMANHO_MAXIMO_BUSCA = 120;

export interface Ordenacao<C extends string> {
  campo: C;
  direcao: 'asc' | 'desc';
}

export interface Filtros<C extends string> {
  busca?: string;
  estado: Estado;
  ordenacao: Ordenacao<C>;
}

const CONTROLE = /\p{Cc}/u;

/** `null` = inválida; `undefined` = sem busca. */
function lerBusca(valor: unknown): string | undefined | null {
  if (valor === undefined) return undefined;
  if (typeof valor !== 'string') return null;
  const aparada = valor.normalize('NFC').trim();
  if (CONTROLE.test(aparada)) return null;
  const busca = aparada.replace(/\s+/g, ' ');
  if (busca.length > TAMANHO_MAXIMO_BUSCA) return null;
  return busca === '' ? undefined : busca;
}

/** Lê `?ordenar` (`-campo` inverte); o primeiro de `campos` é o padrão, ascendente. */
export function lerOrdenacao<C extends string>(
  consulta: Record<string, unknown>,
  campos: readonly [C, ...C[]],
): Ordenacao<C> {
  const ordenar = consulta['ordenar'] ?? campos[0];
  const texto = typeof ordenar === 'string' ? ordenar : '';
  const direcao = texto.startsWith('-') ? 'desc' : 'asc';
  const campo = campos.find((c) => c === (direcao === 'desc' ? texto.slice(1) : texto));
  if (campo === undefined) {
    throw new RequisicaoInvalidaException([
      { campo: 'ordenar', mensagem: `Ordene por um de: ${campos.join(', ')}.` },
    ]);
  }
  return { campo, direcao };
}

/**
 * Lê `?pagina&tamanho&busca&estado&ordenar`. `campos` são os aceitos em `ordenar` (`-campo` inverte);
 * o primeiro é o padrão, ascendente. Valor inválido ou repetido é 400 com erro por campo.
 */
export function lerListagem<C extends string>(
  consulta: Record<string, unknown>,
  campos: readonly [C, ...C[]],
): Paginacao & Filtros<C> {
  const erros: ErroCampo[] = [];
  let paginacao: Paginacao | undefined;
  try {
    paginacao = lerPaginacao(consulta);
  } catch (erro) {
    if (!(erro instanceof RequisicaoInvalidaException)) throw erro;
    erros.push(...erro.erros);
  }

  const busca = lerBusca(consulta['busca']);
  if (busca === null) {
    erros.push({
      campo: 'busca',
      mensagem: `A busca deve ser um texto de até ${TAMANHO_MAXIMO_BUSCA} caracteres.`,
    });
  }

  const pedido = consulta['estado'] ?? 'ativos';
  const estado = ESTADOS.find((e) => e === pedido);
  if (estado === undefined) {
    erros.push({ campo: 'estado', mensagem: `Estado deve ser um de: ${ESTADOS.join(', ')}.` });
  }

  let ordenacao: Ordenacao<C> | undefined;
  try {
    ordenacao = lerOrdenacao(consulta, campos);
  } catch (erro) {
    if (!(erro instanceof RequisicaoInvalidaException)) throw erro;
    erros.push(...erro.erros);
  }

  if (!paginacao || busca === null || !estado || !ordenacao) {
    throw new RequisicaoInvalidaException(erros);
  }
  return {
    ...paginacao,
    ...(busca === undefined ? {} : { busca }),
    estado,
    ordenacao,
  };
}

/** Filtro por identificador, opcional; malformado ou repetido é 400. */
export function lerFiltroId(consulta: Record<string, unknown>, campo: string): string | undefined {
  const valor = consulta[campo];
  if (valor === undefined) return undefined;
  if (typeof valor !== 'string' || !ehUuid(valor)) {
    throw new RequisicaoInvalidaException([{ campo, mensagem: 'Identificador inválido.' }]);
  }
  return valor.toLowerCase();
}
