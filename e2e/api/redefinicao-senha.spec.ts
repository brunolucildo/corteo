import { expect, test } from '@playwright/test';
import {
  API,
  API_BANCO_FORA,
  SENHA,
  cadastrar,
  emailUnico,
  entrar,
  ipUnico,
  renovar,
  valorDoCookie,
} from './auxiliar-autenticacao';
import { aguardarMensagens, mensagensPara, tokenDaMensagem } from './auxiliar-email';

const MENSAGEM_FIXA = 'Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.';
const SENHA_NOVA = 'SenhaNovaFicticia#2027';

test.describe('API: redefinição de senha', () => {
  function pedir(request: Parameters<typeof cadastrar>[0], email: string, ip = ipUnico()) {
    return request.post(`${API}/v1/autenticacao/redefinicao-senha`, {
      headers: { 'X-Forwarded-For': ip },
      data: { email },
    });
  }

  function confirmar(
    request: Parameters<typeof cadastrar>[0],
    token: string,
    senha = SENHA_NOVA,
    ip = ipUnico(),
  ) {
    return request.post(`${API}/v1/autenticacao/redefinicao-senha/confirmar`, {
      headers: { 'X-Forwarded-For': ip },
      data: { token, senha },
    });
  }

  async function contaComPedido(request: Parameters<typeof cadastrar>[0]) {
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);
    expect((await pedir(request, email)).status()).toBe(202);
    const [mensagem] = await aguardarMensagens(email, 1);
    return { email, token: tokenDaMensagem(mensagem!), mensagem: mensagem! };
  }

  test('fluxo completo: pede, recebe o link, troca a senha e entra com a nova', async ({
    request,
  }) => {
    const { email, token, mensagem } = await contaComPedido(request);

    expect(mensagem.assunto).toContain('Redefinição de senha');
    expect(mensagem.corpo).toContain('/redefinir-senha#token=');
    expect(mensagem.corpo).not.toContain('?token=');
    const troca = await confirmar(request, token);
    expect(troca.status()).toBe(204);
    expect(troca.headers()['cache-control']).toBe('no-store');
    expect((await entrar(request, email, SENHA_NOVA)).status()).toBe(200);
    expect((await entrar(request, email, SENHA)).status()).toBe(401);
  });

  test('reuso do link é recusado com 400 e erro no campo token', async ({ request }) => {
    const { token } = await contaComPedido(request);
    expect((await confirmar(request, token)).status()).toBe(204);

    const reuso = await confirmar(request, token, 'OutraSenha#2028');

    expect(reuso.status()).toBe(400);
    expect(reuso.headers()['content-type']).toContain('application/problem+json');
    expect(((await reuso.json()) as { erros: unknown }).erros).toEqual([
      { campo: 'token', mensagem: 'Link inválido ou expirado. Peça um novo link.' },
    ]);
  });

  test('o primeiro token deixa de valer depois de um segundo pedido', async ({ request }) => {
    const { email, token: primeiro } = await contaComPedido(request);
    expect((await pedir(request, email)).status()).toBe(202);
    const [, segunda] = await aguardarMensagens(email, 2);
    const segundo = tokenDaMensagem(segunda!);

    expect((await confirmar(request, primeiro)).status()).toBe(400);
    expect((await confirmar(request, segundo)).status()).toBe(204);
  });

  test('a sessão antiga é recusada ao renovar depois da troca (R3)', async ({ request }) => {
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);
    const login = await entrar(request, email);
    expect(login.status()).toBe(200);
    const cookie = valorDoCookie(login);
    expect((await pedir(request, email)).status()).toBe(202);
    const [mensagem] = await aguardarMensagens(email, 1);

    expect((await confirmar(request, tokenDaMensagem(mensagem!))).status()).toBe(204);

    expect((await renovar(request, cookie)).status()).toBe(401);
  });

  test('senha fora da política: 400 no campo senha e o link continua valendo', async ({
    request,
  }) => {
    const { token } = await contaComPedido(request);

    const fraca = await confirmar(request, token, 'fraca');

    expect(fraca.status()).toBe(400);
    expect(((await fraca.json()) as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe(
      'senha',
    );
    expect((await confirmar(request, token)).status()).toBe(204);
  });

  test('token inventado ou malformado: o mesmo 400', async ({ request }) => {
    for (const token of ['A'.repeat(43), 'curto']) {
      const r = await confirmar(request, token);
      expect(r.status()).toBe(400);
      expect(((await r.json()) as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe(
        'token',
      );
    }
  });

  test('e-mail inexistente: resposta igual à de um existente e nenhuma mensagem capturada', async ({
    request,
  }) => {
    const existente = emailUnico();
    const fantasma = emailUnico();
    expect((await cadastrar(request, existente)).status()).toBe(201);

    const a = await pedir(request, existente);
    const b = await pedir(request, fantasma);

    expect([a.status(), b.status()]).toEqual([202, 202]);
    expect(await b.json()).toEqual(await a.json());
    expect(await a.json()).toEqual({ mensagem: MENSAGEM_FIXA });
    expect(b.headers()['cache-control']).toBe('no-store');
    expect(b.headers()['referrer-policy']).toBe('no-referrer');
    // O envio do existente chega; o do inexistente nunca existe.
    await aguardarMensagens(existente, 1);
    await new Promise((resolver) => setTimeout(resolver, 1000));
    expect(await mensagensPara(fantasma)).toEqual([]);
  });

  test('e-mail malformado: 400 com erro no campo email', async ({ request }) => {
    const r = await pedir(request, 'isto-nao-e-email');
    expect(r.status()).toBe(400);
    expect(((await r.json()) as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe('email');
  });

  test('o 4º pedido da mesma conta é 429 problem+json com Retry-After', async ({ request }) => {
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);
    for (let i = 0; i < 3; i += 1) expect((await pedir(request, email)).status()).toBe(202);

    const bloqueado = await pedir(request, email);

    expect(bloqueado.status()).toBe(429);
    expect(bloqueado.headers()['content-type']).toContain('application/problem+json');
    expect(bloqueado.headers()['retry-after']).toBe('3600');
    expect(await bloqueado.json()).toMatchObject({
      status: 429,
      detail: 'Muitas tentativas. Tente novamente mais tarde.',
    });
  });

  test('conta inexistente recebe o mesmo 429 e Retry-After', async ({ request }) => {
    const fantasma = emailUnico();
    for (let i = 0; i < 3; i += 1) expect((await pedir(request, fantasma)).status()).toBe(202);
    const bloqueado = await pedir(request, fantasma);
    expect(bloqueado.status()).toBe(429);
    expect(bloqueado.headers()['retry-after']).toBe('3600');
  });

  test('trocar a senha desbloqueia o login do par e-mail + origem', async ({ request }) => {
    const email = emailUnico();
    const ip = ipUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);
    for (let i = 0; i < 5; i += 1) {
      expect((await entrar(request, email, 'Errada#9999', ip)).status()).toBe(401);
    }
    expect((await entrar(request, email, SENHA, ip)).status()).toBe(429);
    expect((await pedir(request, email)).status()).toBe(202);
    const [mensagem] = await aguardarMensagens(email, 1);

    expect((await confirmar(request, tokenDaMensagem(mensagem!), SENHA_NOVA, ip)).status()).toBe(
      204,
    );

    expect((await entrar(request, email, SENHA_NOVA, ip)).status()).toBe(200);
  });

  test('banco fora: pedido e confirmação dão 503 problem+json neutro', async ({ request }) => {
    const pedido = await request.post(`${API_BANCO_FORA}/v1/autenticacao/redefinicao-senha`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: { email: emailUnico() },
    });
    const confirmacao = await request.post(
      `${API_BANCO_FORA}/v1/autenticacao/redefinicao-senha/confirmar`,
      {
        headers: { 'X-Forwarded-For': ipUnico() },
        data: { token: 'A'.repeat(43), senha: SENHA_NOVA },
      },
    );

    for (const r of [pedido, confirmacao]) {
      expect(r.status()).toBe(503);
      expect(r.headers()['content-type']).toContain('application/problem+json');
    }
  });
});
