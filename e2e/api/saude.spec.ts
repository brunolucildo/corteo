import { expect, test } from '@playwright/test';
import { PORTA_API, PORTA_API_BANCO_FORA } from '../portas';

const API = `http://127.0.0.1:${PORTA_API}`;
const API_BANCO_FORA = `http://127.0.0.1:${PORTA_API_BANCO_FORA}`;

test.describe('API: GET /v1/saude', () => {
  test('responde 200 com api e banco ok (banco real)', async ({ request }) => {
    const resposta = await request.get(`${API}/v1/saude`);

    expect(resposta.status()).toBe(200);
    expect(await resposta.json()).toEqual({
      estado: 'ok',
      componentes: { api: 'ok', banco: 'ok' },
    });
  });

  test('responde 503 problem+json sem vazar detalhe interno com o banco fora', async ({
    request,
  }) => {
    const resposta = await request.get(`${API_BANCO_FORA}/v1/saude`);
    const texto = await resposta.text();

    expect(resposta.status()).toBe(503);
    expect(resposta.headers()['content-type']).toContain('application/problem+json');
    expect(JSON.parse(texto)).toMatchObject({
      status: 503,
      instance: '/v1/saude',
      componentes: { api: 'ok', banco: 'indisponivel' },
    });
    expect(texto).not.toContain('postgresql://');
    expect(texto).not.toContain('senha');
  });

  test('rota inexistente devolve problem+json com correlationId', async ({ request }) => {
    const resposta = await request.get(`${API}/v1/nao-existe`);
    const corpo = (await resposta.json()) as Record<string, unknown>;

    expect(resposta.status()).toBe(404);
    expect(resposta.headers()['content-type']).toContain('application/problem+json');
    expect(corpo).toMatchObject({ type: 'about:blank', status: 404, instance: '/v1/nao-existe' });
    expect(typeof corpo['correlationId']).toBe('string');
    expect(corpo['correlationId']).toBe(resposta.headers()['x-correlation-id']);
  });

  test('ecoa o cabeçalho de correlação recebido', async ({ request }) => {
    const id = 'e2e-correlacao-12345';
    const resposta = await request.get(`${API}/v1/saude`, {
      headers: { 'X-Correlation-Id': id },
    });

    expect(resposta.headers()['x-correlation-id']).toBe(id);
  });

  test('gera um identificador de correlação quando não é enviado', async ({ request }) => {
    const resposta = await request.get(`${API}/v1/saude`);

    expect(resposta.headers()['x-correlation-id']).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });
});
