import { expect, test } from '@playwright/test';
import { SENHA, cadastrar, emailUnico, entrar, ipUnico } from './auxiliar-autenticacao';

test.describe('API: limite de tentativas (R8)', () => {
  test('5 senhas erradas dão 401; a 6ª é 429 problem+json com Retry-After, mesmo com a senha certa', async ({
    request,
  }) => {
    const email = emailUnico();
    const ip = ipUnico();
    await cadastrar(request, email);
    for (let i = 0; i < 5; i += 1) {
      expect((await entrar(request, email, 'Errada#9999', ip)).status()).toBe(401);
    }

    const bloqueada = await entrar(request, email, SENHA, ip);

    expect(bloqueada.status()).toBe(429);
    expect(bloqueada.headers()['content-type']).toContain('application/problem+json');
    expect(bloqueada.headers()['retry-after']).toBe('900');
    expect(bloqueada.headers()['set-cookie']).toBeUndefined();
    expect(await bloqueada.json()).toMatchObject({
      status: 429,
      detail: 'Muitas tentativas. Tente novamente mais tarde.',
    });
  });

  test('conta inexistente recebe o mesmo 429 e Retry-After (sem revelar se a conta existe)', async ({
    request,
  }) => {
    const email = emailUnico();
    const fantasma = emailUnico();
    const ip = ipUnico();
    await cadastrar(request, email);
    for (let i = 0; i < 5; i += 1) {
      await entrar(request, email, 'Errada#9999', ip);
      await entrar(request, fantasma, 'Errada#9999', ip);
    }

    const a = await entrar(request, email, 'Errada#9999', ip);
    const b = await entrar(request, fantasma, 'Errada#9999', ip);

    expect([a.status(), b.status()]).toEqual([429, 429]);
    expect(b.headers()['retry-after']).toBe(a.headers()['retry-after']);
    const corpo = async (r: typeof a): Promise<unknown> =>
      Object.fromEntries(
        Object.entries((await r.json()) as Record<string, unknown>).filter(
          ([chave]) => chave !== 'correlationId',
        ),
      );
    expect(await corpo(b)).toEqual(await corpo(a));
  });

  test('o limite é por e-mail + origem: outro IP (X-Forwarded-For) não é bloqueado', async ({
    request,
  }) => {
    const email = emailUnico();
    const ip = ipUnico();
    await cadastrar(request, email);
    for (let i = 0; i < 6; i += 1) await entrar(request, email, 'Errada#9999', ip);

    expect((await entrar(request, email, SENHA, ip)).status()).toBe(429);
    expect((await entrar(request, email, SENHA, ipUnico())).status()).toBe(200);
  });

  test('login com sucesso zera o contador de falhas', async ({ request }) => {
    const email = emailUnico();
    const ip = ipUnico();
    await cadastrar(request, email);
    for (let i = 0; i < 4; i += 1) await entrar(request, email, 'Errada#9999', ip);
    expect((await entrar(request, email, SENHA, ip)).status()).toBe(200);

    for (let i = 0; i < 5; i += 1) {
      expect((await entrar(request, email, 'Errada#9999', ip)).status()).toBe(401);
    }
    expect((await entrar(request, email, 'Errada#9999', ip)).status()).toBe(429);
  });

  test('cadastro: 5 respostas 409 por origem bloqueiam a 6ª tentativa com 429', async ({
    request,
  }) => {
    const email = emailUnico();
    const ip = ipUnico();
    expect((await cadastrar(request, email, ip)).status()).toBe(201);
    for (let i = 0; i < 5; i += 1) expect((await cadastrar(request, email, ip)).status()).toBe(409);

    const bloqueado = await cadastrar(request, emailUnico(), ip);

    expect(bloqueado.status()).toBe(429);
    expect(bloqueado.headers()['retry-after']).toBe('900');
    expect((await cadastrar(request, emailUnico(), ipUnico())).status()).toBe(201);
  });

  test('requisições paralelas não passam do limite: 12 tentativas simultâneas, no máximo 5 chegam à senha', async ({
    request,
  }) => {
    const email = emailUnico();
    const ip = ipUnico();
    await cadastrar(request, email);

    const respostas = await Promise.all(
      Array.from({ length: 12 }, () => entrar(request, email, 'Errada#9999', ip)),
    );
    const status = respostas.map((r) => r.status());

    expect(status.filter((s) => s === 401)).toHaveLength(5);
    expect(status.filter((s) => s === 429)).toHaveLength(7);
  });
});
