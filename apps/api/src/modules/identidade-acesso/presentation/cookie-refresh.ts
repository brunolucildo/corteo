import type { CookieOptions } from 'express';

export const NOME_COOKIE_REFRESH = 'corteo_refresh';
/** Cookie só trafega nas rotas de autenticação (renovar/sair), nunca no resto da API. */
export const CAMINHO_COOKIE_REFRESH = '/v1/autenticacao';
export const CABECALHO_CSRF = 'x-corteo-requisicao';
export const VALOR_CABECALHO_CSRF = 'web';

/**
 * HttpOnly, Secure, SameSite=Strict e sem `Domain` (cookie preso ao host da API). `Secure` nunca é
 * desligado, nem em teste: o E2E lê o `Set-Cookie` e reenvia à mão.
 */
export function opcoesCookieRefresh(expiraEm: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: CAMINHO_COOKIE_REFRESH,
    expires: expiraEm,
  };
}

export const opcoesLimpezaCookie: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: CAMINHO_COOKIE_REFRESH,
};

export function lerCookie(cabecalho: string | undefined, nome: string): string | undefined {
  if (!cabecalho) return undefined;
  for (const par of cabecalho.split(';')) {
    const indice = par.indexOf('=');
    if (indice < 0 || par.slice(0, indice).trim() !== nome) continue;
    const bruto = par.slice(indice + 1).trim();
    try {
      return decodeURIComponent(bruto);
    } catch {
      return undefined;
    }
  }
  return undefined;
}
