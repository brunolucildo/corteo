export const TAMANHO_MAXIMO_EMAIL = 254;
const TAMANHO_MAXIMO_PARTE_LOCAL = 64;
const FORMATO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/u;
const CONTROLE = /\p{Cc}/u;

/**
 * E-mail normalizado: sem espaços nas pontas e em minúsculas (identidade única por conta).
 * Devolve `undefined` se o formato for inválido ou passar de 254 caracteres.
 */
export function normalizarEmail(texto: string): string | undefined {
  const email = texto.trim().toLowerCase();
  if (email.length === 0 || email.length > TAMANHO_MAXIMO_EMAIL) return undefined;
  if (CONTROLE.test(email) || !FORMATO.test(email)) return undefined;
  const parteLocal = email.slice(0, email.indexOf('@'));
  return parteLocal.length <= TAMANHO_MAXIMO_PARTE_LOCAL ? email : undefined;
}
