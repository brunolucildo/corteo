import { expect, test } from '@playwright/test';
import { API, comAcesso, criarSessao, renovar, sair } from './auxiliar-autenticacao';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1';

interface ItemSessao {
  id: string;
  agente: string;
  criadaEm: string;
  atual: boolean;
}

test.describe('API: sair e sessões (R7)', () => {
  test('sair encerra a sessão: 204, cookie limpo, acesso recusado na hora e refresh inválido', async ({
    request,
  }) => {
    const { cookie, acesso } = await criarSessao(request);

    const resposta = await sair(request, cookie);

    expect(resposta.status()).toBe(204);
    expect(
      resposta.headersArray().find((h) => h.name.toLowerCase() === 'set-cookie')?.value,
    ).toContain('corteo_refresh=;');
    const protegida = await request.get(`${API}/v1/autenticacao/conta`, {
      headers: comAcesso(acesso),
    });
    expect(protegida.status()).toBe(401);
    expect((await renovar(request, cookie)).status()).toBe(401);
  });

  test('sair é idempotente (repetir, sem cookie ou com lixo continua 204)', async ({ request }) => {
    const { cookie } = await criarSessao(request);

    expect((await sair(request, cookie)).status()).toBe(204);
    expect((await sair(request, cookie)).status()).toBe(204);
    expect((await sair(request, undefined)).status()).toBe(204);
    expect((await sair(request, 'lixo')).status()).toBe(204);
  });

  test('sair sem Origin válido ou sem o cabeçalho próprio é 403 e a sessão segue ativa', async ({
    request,
  }) => {
    const { cookie, acesso } = await criarSessao(request);

    expect((await sair(request, cookie, {})).status()).toBe(403);
    const eu = await request.get(`${API}/v1/autenticacao/conta`, { headers: comAcesso(acesso) });
    expect(eu.status()).toBe(200);
  });

  test('lista as sessões da conta (rótulo grosso, criada em, atual), sem IP nem User-Agent bruto', async ({
    request,
  }) => {
    const a = await criarSessao(request, CHROME);
    await criarSessao(request, SAFARI, a.email);

    const lista = await request.get(`${API}/v1/autenticacao/sessoes`, {
      headers: comAcesso(a.acesso),
    });
    const texto = await lista.text();
    const itens = (JSON.parse(texto) as { itens: ItemSessao[] }).itens;

    expect(lista.status()).toBe(200);
    expect(itens).toHaveLength(2);
    expect(itens.map((s) => s.agente).sort()).toEqual(['Chrome em Windows', 'Safari em iOS']);
    expect(itens.filter((s) => s.atual)).toHaveLength(1);
    expect(itens.find((s) => s.atual)?.agente).toBe('Chrome em Windows');
    expect(Number.isNaN(Date.parse(itens[0]!.criadaEm))).toBe(false);
    expect(texto).not.toContain('Mozilla');
    expect(texto).not.toMatch(/\d+\.\d+\.\d+\.\d+/); // nenhum IP
  });

  test('encerrar uma sessão: só ela deixa de valer e de renovar; a outra segue', async ({
    request,
  }) => {
    const a = await criarSessao(request, CHROME);
    const b = await criarSessao(request, SAFARI, a.email);
    const lista = await request.get(`${API}/v1/autenticacao/sessoes`, {
      headers: comAcesso(a.acesso),
    });
    const alvo = ((await lista.json()) as { itens: ItemSessao[] }).itens.find((s) => !s.atual);

    const r = await request.delete(`${API}/v1/autenticacao/sessoes/${alvo?.id}`, {
      headers: comAcesso(a.acesso),
    });

    expect(r.status()).toBe(204);
    expect(
      (
        await request.get(`${API}/v1/autenticacao/conta`, { headers: comAcesso(b.acesso) })
      ).status(),
    ).toBe(401);
    expect((await renovar(request, b.cookie)).status()).toBe(401);
    expect(
      (
        await request.get(`${API}/v1/autenticacao/conta`, { headers: comAcesso(a.acesso) })
      ).status(),
    ).toBe(200);
    expect((await renovar(request, a.cookie)).status()).toBe(200);
  });

  test('sessão de outra conta é 404 (igual a inexistente) e continua ativa', async ({
    request,
  }) => {
    const minha = await criarSessao(request);
    const dela = await criarSessao(request);
    const listaDela = await request.get(`${API}/v1/autenticacao/sessoes`, {
      headers: comAcesso(dela.acesso),
    });
    const idDela = ((await listaDela.json()) as { itens: ItemSessao[] }).itens[0]!.id;

    const alheia = await request.delete(`${API}/v1/autenticacao/sessoes/${idDela}`, {
      headers: comAcesso(minha.acesso),
    });
    const inexistente = await request.delete(
      `${API}/v1/autenticacao/sessoes/33333333-3333-4333-8333-333333333333`,
      { headers: comAcesso(minha.acesso) },
    );

    expect(alheia.status()).toBe(404);
    expect(inexistente.status()).toBe(404);
    expect(alheia.headers()['content-type']).toContain('application/problem+json');
    expect(await alheia.json()).toMatchObject({ detail: 'Sessão não encontrada.' });
    expect((await renovar(request, dela.cookie)).status()).toBe(200);
  });

  test('listar e encerrar exigem autenticação', async ({ request }) => {
    expect((await request.get(`${API}/v1/autenticacao/sessoes`)).status()).toBe(401);
    expect(
      (
        await request.delete(`${API}/v1/autenticacao/sessoes/33333333-3333-4333-8333-333333333333`)
      ).status(),
    ).toBe(401);
  });

  test('depois de sair é possível logar de novo na mesma conta', async ({ request }) => {
    const { cookie, email } = await criarSessao(request);
    await sair(request, cookie);

    const novo = await criarSessao(request, undefined, email);

    expect((await renovar(request, novo.cookie)).status()).toBe(200);
  });
});
