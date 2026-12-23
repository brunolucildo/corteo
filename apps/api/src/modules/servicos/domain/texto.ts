export { normalizarNome, TAMANHO_MAXIMO_NOME } from '../../../shared/texto.js';

export const TAMANHO_MAXIMO_DESCRICAO = 500;

/** Controles recusados na descrição: todos menos a quebra de linha. */
const CONTROLE_SEM_QUEBRA = /[^\P{Cc}\n]/u;

/**
 * Descrição opcional: ausente, `null` ou vazia vira `null`; aceita quebra de linha (`\r\n` vira `\n`).
 * `undefined` = inválida (não é texto, grande demais ou com outro caractere de controle).
 */
export function normalizarDescricao(valor: unknown): string | null | undefined {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') return undefined;
  const descricao = valor.normalize('NFC').replace(/\r\n?/g, '\n').trim();
  if (descricao.length === 0) return null;
  if (descricao.length > TAMANHO_MAXIMO_DESCRICAO) return undefined;
  return CONTROLE_SEM_QUEBRA.test(descricao) ? undefined : descricao;
}
