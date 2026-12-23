import { expect, test } from '@playwright/test';
import { cadastrar, entrar as entrarPelaApi, valorDoCookie } from '../api/auxiliar-autenticacao';
import {
  API,
  SENHA,
  cadastrarPelaTela,
  emailUnico,
  entrarPelaTela,
  ipUnico,
  usarIpUnico,
} from './auxiliar-web';

const NOME = 'Pessoa Ficticia Web';

test.describe('web: cadastro, entrar, área e sair (R9)', () => {
  test('cadastro → entrar → área → recarregar mantém a sessão → sair → a área volta ao login', async ({
    page,
  }) => {
    await usarIpUnico(page);
    const email = emailUnico();

    await cadastrarPelaTela(page, NOME, email);
    await expect(page.getByRole('status')).toContainText('Conta criada');

    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Olá, ${NOME}`);

    // O acesso vive só em memória: recarregar passa pela renovação via cookie e mantém a sessão.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Olá, ${NOME}`);

    // Nada de token em localStorage/sessionStorage.
    const estado = await page.context().storageState();
    expect(JSON.stringify(estado.origins)).not.toMatch(/eyJ/);
    const cookie = estado.cookies.find((c) => c.name === 'corteo_refresh');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/v1/autenticacao' });

    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/entrar\?motivo=saiu/);

    await page.goto('/area');
    await expect(page).toHaveURL(/\/entrar$/);
    await page.goto('/area/sessoes');
    await expect(page).toHaveURL(/\/entrar$/);
  });

  test('rota protegida sem sessão redireciona ao login', async ({ page }) => {
    await page.goto('/area');
    await expect(page).toHaveURL(/\/entrar$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
  });

  test('cadastro: aceites começam desmarcados e a tela exige os dois sem chamar a API', async ({
    page,
  }) => {
    await usarIpUnico(page);
    const chamadas: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/v1/autenticacao/cadastro')) chamadas.push(r.url());
    });
    await page.goto('/cadastrar');
    await expect(page.getByLabel(/termos de uso/)).not.toBeChecked();
    await expect(page.getByLabel(/política de privacidade/)).not.toBeChecked();

    await page.getByLabel('Nome').fill(NOME);
    await page.getByLabel('E-mail').fill(emailUnico());
    await page.getByLabel('Senha').fill(SENHA);
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.getByText('É preciso aceitar os termos de uso')).toBeVisible();
    await expect(page.getByText('É preciso aceitar a política de privacidade')).toBeVisible();
    await expect(page.getByLabel(/termos de uso/)).toBeFocused();
    expect(chamadas).toHaveLength(0);
  });

  test('cadastro: erros por campo vindos da API (senha fraca)', async ({ page }) => {
    await usarIpUnico(page);
    await page.goto('/cadastrar');
    await page.getByLabel('Nome').fill(NOME);
    await page.getByLabel('E-mail').fill(emailUnico());
    await page.getByLabel('Senha').fill('fraca');
    await page.getByLabel(/termos de uso/).check();
    await page.getByLabel(/política de privacidade/).check();
    await page.getByRole('button', { name: 'Criar conta' }).click();

    const campo = page.getByLabel('Senha');
    await expect(campo).toHaveAttribute('aria-invalid', 'true');
    await expect(campo).toBeFocused();
    await expect(page.locator('#senha-erro')).not.toBeEmpty();
    await expect(page).toHaveURL(/\/cadastrar$/);
  });

  test('cadastro: e-mail já cadastrado aparece no campo', async ({ page, request }) => {
    await usarIpUnico(page);
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);

    await page.goto('/cadastrar');
    await page.getByLabel('Nome').fill(NOME);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha').fill(SENHA);
    await page.getByLabel(/termos de uso/).check();
    await page.getByLabel(/política de privacidade/).check();
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator('#email-erro')).toHaveText('E-mail já cadastrado.');
    await expect(page.getByLabel('E-mail')).toBeFocused();
  });

  test('termos e privacidade são páginas provisórias', async ({ page }) => {
    for (const [caminho, titulo] of [
      ['/termos', 'Termos de uso'],
      ['/privacidade', 'Política de privacidade'],
    ] as const) {
      await page.goto(caminho);
      await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
      await expect(page.getByRole('note')).toContainText('Texto provisório');
    }
  });

  test('login: o erro é neutro (e-mail inexistente e senha errada dão a mesma mensagem)', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);

    await entrarPelaTela(page, email, 'Errada#9999');
    await expect(page.locator('main [role="alert"]')).toHaveText('E-mail ou senha incorretos.');
    await expect(page).toHaveURL(/\/entrar$/);

    await entrarPelaTela(page, emailUnico(), SENHA);
    await expect(page.locator('main [role="alert"]')).toHaveText('E-mail ou senha incorretos.');
  });

  test('login: o bloqueio 429 mostra o tempo de espera', async ({ page, request }) => {
    await usarIpUnico(page);
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);

    await page.goto('/entrar');
    for (let i = 0; i < 5; i++) {
      await page.getByLabel('E-mail').fill(email);
      await page.getByLabel('Senha').fill('Errada#9999');
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page.locator('main [role="alert"]')).toHaveText('E-mail ou senha incorretos.');
    }
    await page.getByLabel('Senha').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.locator('main [role="alert"]')).toHaveText(
      'Muitas tentativas. Tente novamente em 15 minutos.',
    );
    await expect(page).toHaveURL(/\/entrar$/);
  });
});

test.describe('web: renovação transparente e sessões (R9)', () => {
  async function logarNaTela(page: import('@playwright/test').Page) {
    await usarIpUnico(page);
    const email = emailUnico();
    await cadastrarPelaTela(page, NOME, email);
    await entrarPelaTela(page, email);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Olá, ${NOME}`);
    return email;
  }

  test('duas abas recarregando juntas não derrubam a sessão', async ({ page, context }) => {
    await logarNaTela(page);
    const outra = await context.newPage();
    await outra.goto('/area');
    await expect(outra.getByRole('heading', { level: 1 })).toHaveText(`Olá, ${NOME}`);

    // Várias rodadas: sem a trava entre abas, dois refresh iguais encerrariam a sessão (reuso).
    for (let i = 0; i < 4; i++) {
      await Promise.all([page.reload(), outra.reload()]);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Olá, ${NOME}`);
      await expect(outra.getByRole('heading', { level: 1 })).toHaveText(`Olá, ${NOME}`);
    }
    await expect(page).toHaveURL(/\/area$/);
    await expect(outra).toHaveURL(/\/area$/);
  });

  test('a tela de sessões lista as sessões, marca a atual e encerra outra', async ({
    page,
    request,
  }) => {
    const email = await logarNaTela(page);
    const outra = await entrarPelaApi(
      request,
      email,
      SENHA,
      ipUnico(),
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
    );
    expect(outra.status()).toBe(200);
    const cookieOutra = valorDoCookie(outra);

    await page.getByRole('link', { name: 'Sessões' }).click();
    await expect(page).toHaveURL(/\/area\/sessoes$/);
    const itens = page.getByRole('list', { name: 'Sessões ativas' }).getByRole('listitem');
    await expect(itens).toHaveCount(2);
    await expect(page.locator('li[data-atual="true"]')).toContainText('Esta sessão');
    await expect(page.locator('li[data-atual="true"]').getByRole('button')).toHaveCount(0);

    await page.getByRole('button', { name: 'Encerrar sessão Safari em iOS' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'encerrada' })).toContainText(
      'Safari em iOS',
    );
    await expect(itens).toHaveCount(1);
    // A sessão encerrada não renova mais.
    const renovada = await request.post(`${API}/v1/autenticacao/renovar`, {
      headers: {
        Origin: 'http://127.0.0.1:3200',
        'X-Corteo-Requisicao': 'web',
        Cookie: `corteo_refresh=${cookieOutra}`,
      },
      data: {},
    });
    expect(renovada.status()).toBe(401);
  });

  test('sessão encerrada por outro lugar volta ao login ao usar a área', async ({
    page,
    context,
  }) => {
    await logarNaTela(page);
    await page.getByRole('link', { name: 'Sessões' }).click();
    await expect(
      page.getByRole('list', { name: 'Sessões ativas' }).getByRole('listitem'),
    ).toHaveCount(1);

    // Sai numa segunda aba (mesmo cookie): a sessão deste navegador deixa de existir.
    const outra = await context.newPage();
    await outra.goto('/area');
    await expect(outra.getByRole('heading', { level: 1 })).toBeVisible();
    await outra.getByRole('button', { name: 'Sair' }).click();
    await expect(outra).toHaveURL(/\/entrar\?motivo=saiu/);

    // O acesso em memória da primeira aba cai com 401 e a renovação é recusada.
    await page.reload();
    await expect(page).toHaveURL(/\/entrar$/);
  });

  test('sair com falha de rede: mostra erro com "Tentar novamente", não redireciona e a sessão segue', async ({
    page,
  }) => {
    await logarNaTela(page);
    await page.route(`${API}/v1/autenticacao/sair`, (rota) => rota.abort('connectionrefused'), {
      times: 1,
    });
    await page.getByRole('button', { name: 'Sair' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Não foi possível encerrar' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/area$/);
    await expect(page).not.toHaveURL(/motivo=saiu/);

    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page).toHaveURL(/\/entrar\?motivo=saiu/);
  });

  test('formulários de cadastro e entrar usam method=post (sem senha na URL em envio nativo)', async ({
    page,
  }) => {
    await page.goto('/entrar');
    await expect(page.locator('form')).toHaveAttribute('method', 'post');
    await page.goto('/cadastrar');
    await expect(page.locator('form')).toHaveAttribute('method', 'post');
  });

  test('sessões: estado de erro com "Tentar novamente"', async ({ page }) => {
    await logarNaTela(page);
    await page.route(`${API}/v1/autenticacao/sessoes`, (rota) => rota.abort('connectionrefused'), {
      times: 1,
    });
    await page.getByRole('link', { name: 'Sessões' }).click();

    await expect(page.locator('main [role="alert"]')).toContainText(
      'Não foi possível carregar as sessões',
    );
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(
      page.getByRole('list', { name: 'Sessões ativas' }).getByRole('listitem'),
    ).toHaveCount(1);
  });
});
