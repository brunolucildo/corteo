export const TAMANHO_MAXIMO_NOME = 120;

const CONTROLE = /\p{Cc}/u;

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
