export const TAMANHO_MAXIMO_NOME = 120;
const CONTROLE = /\p{Cc}/u;

/** Nome sem espaços nas pontas; `undefined` se vazio, grande demais ou com caracteres de controle. */
export function normalizarNome(texto: string): string | undefined {
  const nome = texto.trim();
  if (nome.length === 0 || nome.length > TAMANHO_MAXIMO_NOME) return undefined;
  return CONTROLE.test(nome) ? undefined : nome;
}
