import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { API, corpoCadastro, entrar, emailUnico, ipUnico } from '../api/auxiliar-autenticacao';
import { acrescentarClientes, administradorCli, criarBarbeariaCli } from './auxiliar-barbearias';
import { entrarPelaTela, SENHA, usarIpUnico } from './auxiliar-web';

// Telas de barbearias e acessos (R11). Preparação pelas CLIs e pela API; a interação é pela tela.
// Dados FICTÍCIOS e nomes únicos por teste (o limite de tentativas é por conta).

/** Conta criada pela API, sem vínculo. Devolve o e-mail. */
async function contaSemVinculo(request: APIRequestContext, nome: string): Promise<string> {
  const email = emailUnico();
  const r = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(r.status()).toBe(201);
  return email;
}

/** Cliente: conta criada pela API e já vinculada à barbearia pelo código (POST /v1/vinculos). */
async function clienteNaBarbearia(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<string> {
  const email = await contaSemVinculo(request, nome);
  const login = await entrar(request, email, SENHA, ipUnico());
  expect(login.status()).toBe(200);
  const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
  const vinculo = await request.post(`${API}/v1/vinculos`, {
    headers: { Authorization: `Bearer ${tokenAcesso}` },
    data: { codigo },
  });
  expect(vinculo.status()).toBe(201);
  return email;
}

async function irParaAcessos(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Área da conta' })
    .getByRole('link', { name: 'Acessos' })
    .click();
  await expect(page).toHaveURL(/\/area\/acessos/);
  await expect(page.getByRole('heading', { level: 1, name: 'Acessos' })).toBeVisible();
}

test.describe('web: barbearias e acessos (R11)', () => {
  test('conta sem vínculo: código vazio e inválido dão erro no campo; código válido entra', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const { nome, codigo } = await criarBarbeariaCli('Barbearia Entrada');
    const email = await contaSemVinculo(request, 'Pessoa Entrada');
    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area$/);
    const campo = page.getByRole('textbox', { name: 'Código da barbearia' });
    await expect(campo).toBeVisible();

    await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
    await expect(page.getByText('Informe o código da barbearia.')).toBeVisible();

    await campo.fill('ZZZZ2345');
    await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
    await expect(page.getByText('Barbearia não encontrada. Confira o código.')).toBeVisible();

    await campo.fill('ABC');
    await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
    await expect(page.getByText('Barbearia não encontrada. Confira o código.')).toBeVisible();

    await campo.fill(codigo.toLowerCase());
    await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Você entrou' })).toContainText(
      `Você entrou na barbearia ${nome}.`,
    );
    await expect(page.getByRole('heading', { name: 'Sua barbearia' })).toBeVisible();
    await expect(page.getByText(nome, { exact: true })).toBeVisible();
  });

  test('429 no código: depois de 5 tentativas erradas, a 6ª mostra o tempo de espera', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const email = await contaSemVinculo(request, 'Pessoa Limite');
    await entrarPelaTela(page, email);
    const campo = page.getByRole('textbox', { name: 'Código da barbearia' });
    await expect(campo).toBeVisible();

    for (let i = 0; i < 5; i++) {
      await campo.fill('ZZZZ2345');
      const resposta = page.waitForResponse(
        (r) => r.url() === `${API}/v1/vinculos` && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
      expect((await resposta).status()).toBe(404);
    }
    await campo.fill('ZZZZ2345');
    const bloqueada = page.waitForResponse(
      (r) => r.url() === `${API}/v1/vinculos` && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
    expect((await bloqueada).status()).toBe(429);
    await expect(page.getByRole('alert').filter({ hasText: 'Muitas tentativas' })).toBeVisible();
    await expect(page.getByText(/Tente novamente em \d+ minutos?/)).toBeVisible();
  });

  test('duas barbearias: escolher e trocar a barbearia atual', async ({ page, request }) => {
    await usarIpUnico(page);
    const x = await criarBarbeariaCli('Barbearia Xis');
    const y = await criarBarbeariaCli('Barbearia Ipsilon');
    const email = await clienteNaBarbearia(request, x.codigo, 'Pessoa Duas');
    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area$/);

    // Entra na segunda barbearia pela tela de escolha.
    await page
      .getByRole('navigation', { name: 'Área da conta' })
      .getByRole('link', { name: 'Barbearias' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Barbearias' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Código da barbearia' }).fill(y.codigo);
    await page.getByRole('button', { name: 'Entrar na barbearia' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Você entrou' })).toContainText(
      `Você entrou na barbearia ${y.nome}.`,
    );

    // Troca para a primeira.
    await page.getByRole('button', { name: `Escolher barbearia ${x.nome}` }).click();
    await expect(page).toHaveURL(/\/area$/);
    await expect(page.getByRole('heading', { name: 'Sua barbearia' })).toBeVisible();
    await expect(page.getByText(x.nome, { exact: true })).toBeVisible();
  });

  test('administrador desativa, ativa e altera o papel; a mudança aparece no aviso', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const tag = emailUnico().slice(0, 8);
    const { codigo } = await criarBarbeariaCli('Barbearia Administrada');
    const admin = await administradorCli(request, codigo, `Admin Gestao ${tag}`);
    const clienteNome = `Cliente Gestao ${tag}`;
    await clienteNaBarbearia(request, codigo, clienteNome);

    await entrarPelaTela(page, admin.email);
    await irParaAcessos(page);
    await expect(page.getByRole('list', { name: 'Acessos' })).toContainText(clienteNome);

    await page
      .getByRole('button', { name: `Desativar acesso de ${clienteNome}`, exact: true })
      .click();
    await page
      .getByRole('button', { name: `Confirmar desativação de ${clienteNome}`, exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(`Acesso de ${clienteNome} desativado.`);
    await expect(
      page.getByRole('button', { name: `Ativar acesso de ${clienteNome}`, exact: true }),
    ).toBeVisible();

    await page
      .getByRole('button', { name: `Ativar acesso de ${clienteNome}`, exact: true })
      .click();
    await expect(page.getByRole('status')).toContainText(`Acesso de ${clienteNome} ativado.`);

    await page.getByRole('combobox', { name: `Papel de ${clienteNome}` }).selectOption('barbeiro');
    await page.getByRole('button', { name: `Salvar papel de ${clienteNome}`, exact: true }).click();
    await expect(page.getByRole('status')).toContainText(
      `Papel de ${clienteNome} alterado para Barbeiro.`,
    );
  });

  test('mensagem do último administrador: não se desativa quando é o único', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const tag = emailUnico().slice(0, 8);
    const { codigo } = await criarBarbeariaCli('Barbearia Unica');
    const nome = `Admin Unico ${tag}`;
    const admin = await administradorCli(request, codigo, nome);

    await entrarPelaTela(page, admin.email);
    await irParaAcessos(page);
    await page.getByRole('button', { name: `Desativar acesso de ${nome}`, exact: true }).click();
    await page
      .getByRole('button', { name: `Confirmar desativação de ${nome}`, exact: true })
      .click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'pelo menos um administrador ativo' }),
    ).toBeVisible();
    // Continua ativo: o botão de desativar volta a ser o da linha.
    await expect(
      page.getByRole('button', { name: `Desativar acesso de ${nome}`, exact: true }),
    ).toBeVisible();
  });

  test('desativar o próprio acesso havendo outro administrador: a tela volta à conta sem vínculo', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const tag = emailUnico().slice(0, 8);
    const { codigo } = await criarBarbeariaCli('Barbearia Dois Admins');
    const nomeUm = `Admin Um ${tag}`;
    const um = await administradorCli(request, codigo, nomeUm);
    await administradorCli(request, codigo, `Admin Dois ${tag}`);

    await entrarPelaTela(page, um.email);
    await irParaAcessos(page);
    await page.getByRole('button', { name: `Desativar acesso de ${nomeUm}`, exact: true }).click();
    await page
      .getByRole('button', { name: `Confirmar desativação de ${nomeUm}`, exact: true })
      .click();

    // Sem vínculo ativo, a conta volta a /area e vê o pedido do código de novo.
    await expect(page).toHaveURL(/\/area$/);
    await expect(
      page.getByRole('heading', { name: 'Informe o código da barbearia' }),
    ).toBeVisible();
  });

  test('cliente não vê os acessos: tela de acesso restrito e sem o item no menu', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const { nome, codigo } = await criarBarbeariaCli('Barbearia Restrita');
    const email = await clienteNaBarbearia(request, codigo, 'Pessoa Restrita');
    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area$/);

    const menu = page.getByRole('navigation', { name: 'Área da conta' });
    await expect(menu.getByRole('link', { name: 'Acessos' })).toHaveCount(0);

    await page.goto('/area/acessos');
    await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
    await expect(page.getByText(`Só administradores veem os acessos de ${nome}.`)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Acessos' })).toHaveCount(0);
  });

  test('paginação: 21 acessos aparecem em 2 páginas, com link para a próxima', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const tag = emailUnico().slice(0, 8);
    const { codigo } = await criarBarbeariaCli('Barbearia Paginada');
    const nome = `Admin Pagina ${tag}`;
    const admin = await administradorCli(request, codigo, nome);
    await acrescentarClientes(admin.barbeariaId, 20, tag);

    await entrarPelaTela(page, admin.email);
    await irParaAcessos(page);
    const lista = page.getByRole('list', { name: 'Acessos' });
    await expect(lista.getByRole('listitem')).toHaveCount(20);
    await expect(page.getByText('Página 1 de 2')).toBeVisible();

    await page.getByRole('link', { name: 'Próxima página' }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(page.getByText('Página 2 de 2')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Acessos' }).getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Página anterior' })).toBeVisible();
  });

  test('"Tentar novamente" recupera a lista de acessos depois de um erro', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const tag = emailUnico().slice(0, 8);
    const { codigo } = await criarBarbeariaCli('Barbearia Erro');
    const nome = `Admin Erro ${tag}`;
    const admin = await administradorCli(request, codigo, nome);

    // Só a primeira leitura da lista falha (503); as demais seguem para a API real.
    let falhou = false;
    await page.route(
      (url) => url.pathname === '/v1/acessos',
      async (rota) => {
        if (!falhou) {
          falhou = true;
          await rota.fulfill({
            status: 503,
            contentType: 'application/problem+json',
            body: JSON.stringify({ title: 'indisponivel', status: 503 }),
          });
          return;
        }
        await rota.fallback();
      },
    );

    await entrarPelaTela(page, admin.email);
    await irParaAcessos(page);
    await expect(
      page.getByRole('heading', { name: 'Não foi possível carregar os acessos' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page.getByRole('list', { name: 'Acessos' })).toContainText(nome);
  });
});
