export const TAMANHO_MAXIMO_NOME = 120;
export const TAMANHO_MAXIMO_DESCRICAO = 500;

const CONTROLE = /\p{Cc}/u;
/** Controles recusados na descrição: todos menos a quebra de linha. */
const CONTROLE_SEM_QUEBRA = /[^\P{Cc}\n]/u;

/**
 * Nome em NFC, sem espaços nas pontas e com espaços internos colapsados; `undefined` se não for
 * texto, ficar vazio, passar de 120 ou tiver caracteres de controle.
 */
export function normalizarNome(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const aparado = valor.normalize('NFC').trim();
  if (CONTROLE.test(aparado)) return undefined;
  const nome = aparado.replace(/\s+/g, ' ');
  return nome.length === 0 || nome.length > TAMANHO_MAXIMO_NOME ? undefined : nome;
}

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
