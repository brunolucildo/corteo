import { expect, test } from '@playwright/test';
import { ORIGEM_WEB } from '../portas';
import {
  API,
  API_BANCO_FORA,
  CSRF,
  SENHA,
  cadastrar,
  corpoCadastro,
  criarSessao,
  emailUnico,
  entrar,
  linhaDoCookie,
  renovar,
  valorDoCookie,
} from './auxiliar-autenticacao';

test.describe('API: cadastro (R1, R2, R3)', () => {
  test('cria a conta (201) e depois consegue logar', async ({ request }) => {
    const email = emailUnico();
    const resposta = await cadastrar(request, email);

    expect(resposta.status()).toBe(201);
    const corpo = await resposta.json();
    expect(corpo).toEqual({ id: expect.any(String), nome: 'Pessoa Ficticia', email });
    expect(JSON.stringify(corpo)).not.toContain(SENHA);
    expect((await entrar(request, email)).status()).toBe(200);
  });

  test('e-mail já cadastrado devolve 409 informando o campo', async ({ request }) => {
    const email = emailUnico();
    await cadastrar(request, email);
    const resposta = await cadastrar(request, email.toUpperCase());

    expect(resposta.status()).toBe(409);
    expect(resposta.headers()['content-type']).toContain('application/problem+json');
    expect(await resposta.json()).toMatchObject({
      status: 409,
      erros: [{ campo: 'email', mensagem: 'E-mail já cadastrado.' }],
    });
  });

  test('dados inválidos devolvem 400 com erros por campo', async ({ request }) => {
    const resposta = await request.post(`${API}/v1/autenticacao/cadastro`, {
      data: corpoCadastro('invalido', { nome: '', senha: 'fraca', termosVersao: undefined }),
    });

    expect(resposta.status()).toBe(400);
    const corpo = (await resposta.json()) as { erros: Array<{ campo: string }> };
    expect(corpo.erros.map((e) => e.campo).sort()).toEqual([
      'email',
      'nome',
      'senha',
      'termosVersao',
    ]);
  });

  test('sem aceite, ou com versão desatualizada dos documentos, o cadastro é recusado', async ({
    request,
  }) => {
    const semAceite = await request.post(`${API}/v1/autenticacao/cadastro`, {
      data: corpoCadastro(emailUnico(), { privacidadeVersao: undefined }),
    });
    const antiga = await request.post(`${API}/v1/autenticacao/cadastro`, {
      data: corpoCadastro(emailUnico(), { termosVersao: '1999-antiga' }),
    });

    expect(semAceite.status()).toBe(400);
    expect(antiga.status()).toBe(400);
  });

  test('JSON malformado devolve 400 neutro, sem ecoar a senha', async ({ request }) => {
    const resposta = await request.post(`${API}/v1/autenticacao/cadastro`, {
      headers: { 'Content-Type': 'application/json' },
      data: `{"email":"x@exemplo.invalid","senha":"${SENHA}",`,
    });
    const texto = await resposta.text();

    expect(resposta.status()).toBe(400);
    expect(texto).not.toContain(SENHA);
    expect(JSON.parse(texto)).toMatchObject({ detail: 'Corpo da requisição inválido.' });
  });

  test('cadastro com o banco fora devolve 503 problem+json neutro', async ({ request }) => {
    const resposta = await request.post(`${API_BANCO_FORA}/v1/autenticacao/cadastro`, {
      data: corpoCadastro(emailUnico()),
    });
    const texto = await resposta.text();

    expect(resposta.status()).toBe(503);
    expect(resposta.headers()['content-type']).toContain('application/problem+json');
    expect(texto).not.toContain('postgresql://');
  });
});

test.describe('API: login e guarda (R4, R5)', () => {
  test('devolve o acesso no corpo e o refresh só no cookie HttpOnly/Secure/SameSite=Strict', async ({
    request,
  }) => {
    const email = emailUnico();
    await cadastrar(request, email);
    const resposta = await entrar(request, email);
    const texto = await resposta.text();

    expect(resposta.status()).toBe(200);
    expect(resposta.headers()['cache-control']).toBe('no-store');
    expect(JSON.parse(texto)).toMatchObject({ tipoToken: 'Bearer', expiraEmSegundos: 900 });
    const cookie = linhaDoCookie(resposta);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/v1/autenticacao');
    expect(cookie).not.toMatch(/Domain=/i);
    expect(texto).not.toContain(valorDoCookie(resposta));
    expect(JSON.parse(texto)).not.toHaveProperty('tokenRenovacao');
  });

  test('senha errada e e-mail inexistente respondem 401 com a mesma mensagem', async ({
    request,
  }) => {
    const email = emailUnico();
    await cadastrar(request, email);
    const a = await entrar(request, email, 'Errada#9999');
    const b = await entrar(request, emailUnico(), 'Errada#9999');

    expect(a.status()).toBe(401);
    expect(b.status()).toBe(401);
    expect(((await a.json()) as { detail: string }).detail).toBe(
      ((await b.json()) as { detail: string }).detail,
    );
  });

  test('o token de acesso autentica rota protegida; sem token, adulterado ou fora de Bearer é 401', async ({
    request,
  }) => {
    const { acesso, email } = await criarSessao(request);
    const eu = await request.get(`${API}/v1/autenticacao/conta`, {
      headers: { Authorization: `Bearer ${acesso}` },
    });

    expect(eu.status()).toBe(200);
    expect(await eu.json()).toMatchObject({ email });
    expect((await request.get(`${API}/v1/autenticacao/conta`)).status()).toBe(401);
    for (const cabecalho of [`Bearer ${acesso.slice(0, -2)}xx`, `Basic ${acesso}`]) {
      const r = await request.get(`${API}/v1/autenticacao/conta`, {
        headers: { Authorization: cabecalho },
      });
      expect(r.status()).toBe(401);
    }
  });

  test('modo cookie sem Origin da web e cabeçalho próprio é recusado (403)', async ({
    request,
  }) => {
    const email = emailUnico();
    await cadastrar(request, email);
    const semNada = await request.post(`${API}/v1/autenticacao/entrar`, {
      data: { email, senha: SENHA },
    });
    const origemErrada = await request.post(`${API}/v1/autenticacao/entrar`, {
      headers: { Origin: 'http://evil.invalid', 'X-Corteo-Requisicao': 'web' },
      data: { email, senha: SENHA },
    });

    expect(semNada.status()).toBe(403);
    expect(origemErrada.status()).toBe(403);
  });

  test('login com o banco fora devolve 503 problem+json', async ({ request }) => {
    const resposta = await request.post(`${API_BANCO_FORA}/v1/autenticacao/entrar`, {
      headers: CSRF,
      data: { email: emailUnico(), senha: SENHA },
    });

    expect(resposta.status()).toBe(503);
    expect(resposta.headers()['content-type']).toContain('application/problem+json');
  });

  test('CORS: a origem da web recebe credenciais permitidas; outra origem não recebe nada', async ({
    request,
  }) => {
    const permitida = await request.fetch(`${API}/v1/autenticacao/entrar`, {
      method: 'OPTIONS',
      headers: {
        Origin: ORIGEM_WEB,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,x-corteo-requisicao',
      },
    });
    const negada = await request.fetch(`${API}/v1/autenticacao/entrar`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://evil.invalid', 'Access-Control-Request-Method': 'POST' },
    });

    expect(permitida.headers()['access-control-allow-origin']).toBe(ORIGEM_WEB);
    expect(permitida.headers()['access-control-allow-credentials']).toBe('true');
    expect(negada.headers()['access-control-allow-origin']).toBeUndefined();
  });
});

test.describe('API: refresh com rotação (R6)', () => {
  test('gira o refresh: novo cookie e novo acesso, sem refresh no corpo', async ({ request }) => {
    const { cookie } = await criarSessao(request);
    const resposta = await renovar(request, cookie);
    const texto = await resposta.text();

    expect(resposta.status()).toBe(200);
    expect(resposta.headers()['cache-control']).toBe('no-store');
    expect(valorDoCookie(resposta)).not.toBe(cookie);
    expect(texto).not.toContain(valorDoCookie(resposta));
    expect(JSON.parse(texto)).toHaveProperty('tokenAcesso');
  });

  test('reuso do refresh antigo é 401, encerra a sessão e invalida o refresh novo e o acesso', async ({
    request,
  }) => {
    const { cookie, acesso } = await criarSessao(request);
    const girado = valorDoCookie(await renovar(request, cookie));

    const reuso = await renovar(request, cookie);

    expect(reuso.status()).toBe(401);
    expect(linhaDoCookie(reuso)).toContain('corteo_refresh=;');
    expect((await renovar(request, girado)).status()).toBe(401);
    const protegida = await request.get(`${API}/v1/autenticacao/conta`, {
      headers: { Authorization: `Bearer ${acesso}` },
    });
    expect(protegida.status()).toBe(401);
  });

  test('sessão de uma conta não depende de outra: reuso numa não encerra a outra', async ({
    request,
  }) => {
    const a = await criarSessao(request);
    const b = await criarSessao(request);
    await renovar(request, a.cookie);
    expect((await renovar(request, a.cookie)).status()).toBe(401);

    expect((await renovar(request, b.cookie)).status()).toBe(200);
  });

  test('renovação sem Origin válido ou sem o cabeçalho próprio é recusada e não gira o refresh', async ({
    request,
  }) => {
    const { cookie } = await criarSessao(request);
    const incompletos: Array<Record<string, string>> = [
      {},
      { Origin: ORIGEM_WEB },
      { 'X-Corteo-Requisicao': 'web' },
    ];
    for (const cabecalhos of incompletos) {
      expect((await renovar(request, cookie, cabecalhos)).status()).toBe(403);
    }
    expect((await renovar(request, cookie)).status()).toBe(200);
  });

  test('sem cookie ou com refresh desconhecido, devolve 401', async ({ request }) => {
    const semCookie = await request.post(`${API}/v1/autenticacao/renovar`, {
      headers: CSRF,
      data: {},
    });

    expect(semCookie.status()).toBe(401);
    expect((await renovar(request, 'A'.repeat(43))).status()).toBe(401);
  });

  test('modo corpo (clientes não-web): refresh no corpo, sem cookie', async ({ request }) => {
    const email = emailUnico();
    await cadastrar(request, email);
    const login = await request.post(`${API}/v1/autenticacao/entrar`, {
      data: { email, senha: SENHA, modo: 'corpo' },
    });
    const { tokenRenovacao } = (await login.json()) as { tokenRenovacao: string };
    const renovada = await request.post(`${API}/v1/autenticacao/renovar`, {
      data: { tokenRenovacao },
    });

    expect(login.headersArray().some((h) => h.name.toLowerCase() === 'set-cookie')).toBe(false);
    expect(renovada.status()).toBe(200);
    expect(((await renovada.json()) as { tokenRenovacao: string }).tokenRenovacao).not.toBe(
      tokenRenovacao,
    );
  });
});
