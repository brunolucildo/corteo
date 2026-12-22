import { randomInt, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { ORIGEM_WEB, PORTA_API, PORTA_API_BANCO_FORA } from '../portas';

export const API = `http://127.0.0.1:${PORTA_API}`;
export const API_BANCO_FORA = `http://127.0.0.1:${PORTA_API_BANCO_FORA}`;
export const CSRF = { Origin: ORIGEM_WEB, 'X-Corteo-Requisicao': 'web' };
// Dados FICTÍCIOS. A versão dos documentos é a vigente (texto provisório) da API.
export const SENHA = 'SenhaFicticia#2026';
export const VERSAO = '2026-12-22-provisorio';

/** E-mail único por teste: os testes rodam em paralelo contra o mesmo banco. */
export function emailUnico(): string {
  return `e2e.${randomUUID()}@exemplo.invalid`;
}

/**
 * IP fictício único por chamada. A API do E2E roda com `TRUST_PROXY=1`, então o `X-Forwarded-For`
 * define a origem do limite de tentativas: cada teste (ou chamada) tem a sua e os 409/401 de um
 * não bloqueiam os outros, nem entre execuções seguidas no mesmo banco.
 */
export function ipUnico(): string {
  return `10.${randomInt(1, 255)}.${randomInt(0, 256)}.${randomInt(1, 255)}`;
}

export function corpoCadastro(
  email: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    nome: 'Pessoa Ficticia',
    email,
    senha: SENHA,
    termosVersao: VERSAO,
    privacidadeVersao: VERSAO,
    ...extra,
  };
}

/** O `Set-Cookie` é lido e reenviado à mão: o cookie é `Secure` e o E2E roda em http, sem desligar isso. */
export function linhaDoCookie(resposta: APIResponse): string {
  const linha = resposta
    .headersArray()
    .find((h) => h.name.toLowerCase() === 'set-cookie' && h.value.startsWith('corteo_refresh='));
  if (!linha) throw new Error('resposta sem o cookie de refresh');
  return linha.value;
}

export function valorDoCookie(resposta: APIResponse): string {
  return linhaDoCookie(resposta).split(';')[0]!.slice('corteo_refresh='.length);
}

export async function cadastrar(
  request: APIRequestContext,
  email: string,
  ip = ipUnico(),
): Promise<APIResponse> {
  return request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ip },
    data: corpoCadastro(email),
  });
}

export async function entrar(
  request: APIRequestContext,
  email: string,
  senha = SENHA,
  ip = ipUnico(),
  agente?: string,
): Promise<APIResponse> {
  return request.post(`${API}/v1/autenticacao/entrar`, {
    headers: {
      ...CSRF,
      'X-Forwarded-For': ip,
      ...(agente ? { 'User-Agent': agente } : {}),
    },
    data: { email, senha },
  });
}

export function renovar(
  request: APIRequestContext,
  cookie: string,
  headers: Record<string, string> = CSRF,
): Promise<APIResponse> {
  return request.post(`${API}/v1/autenticacao/renovar`, {
    headers: { ...headers, Cookie: `corteo_refresh=${cookie}` },
    data: {},
  });
}

export function sair(
  request: APIRequestContext,
  cookie: string | undefined,
  headers: Record<string, string> = CSRF,
): Promise<APIResponse> {
  return request.post(`${API}/v1/autenticacao/sair`, {
    headers: { ...headers, ...(cookie ? { Cookie: `corteo_refresh=${cookie}` } : {}) },
    data: {},
  });
}

export function comAcesso(acesso: string): { Authorization: string } {
  return { Authorization: `Bearer ${acesso}` };
}

export async function criarSessao(
  request: APIRequestContext,
  agente?: string,
  emailExistente?: string,
): Promise<{
  email: string;
  cookie: string;
  acesso: string;
}> {
  const email = emailExistente ?? emailUnico();
  if (!emailExistente) expect((await cadastrar(request, email)).status()).toBe(201);
  const login = await entrar(request, email, SENHA, ipUnico(), agente);
  expect(login.status()).toBe(200);
  const corpo = (await login.json()) as { tokenAcesso: string };
  return { email, cookie: valorDoCookie(login), acesso: corpo.tokenAcesso };
}
