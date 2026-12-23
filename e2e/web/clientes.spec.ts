import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { gerarCpf, pontuarCpf } from '../../apps/api/test/cpf-ficticio';
import {
  API,
  comAcesso,
  corpoCadastro,
  criarSessao,
  emailUnico,
  entrar,
  ipUnico,
} from '../api/auxiliar-autenticacao';
import { administradorCli, criarBarbeariaCli } from './auxiliar-barbearias';
import { entrarPelaTela, usarIpUnico } from './auxiliar-web';

// Telas de clientes (spec 0009, fatia 6). Dados FICTÍCIOS e CPFs gerados. Uma barbearia por teste, criada pela
// CLI; dados de partida pela API; a interação é pela tela. Os textos são os da própria tela.
const CABECALHO = 'X-Barbearia';
const UUID_INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const ADVERTENCIA = 'Desativar não apaga os dados do cliente nem tira o acesso da conta dele.';
const MSG_CPF_REPETIDO = 'Já existe um cliente com este CPF nesta barbearia, ativo ou inativo.';

interface Admin {
  barbeariaId: string;
  acesso: string;
  codigo: string;
}

interface Cliente {
  id: string;
  nome: string;
}

/** Barbearia nova com administrador logado pela tela (barbearia única, já selecionada). */
async function prepararAdmin(
  page: Page,
  request: APIRequestContext,
  rotulo: string,
): Promise<Admin> {
  await usarIpUnico(page);
  const tag = randomUUID().slice(0, 8);
  const barbearia = await criarBarbeariaCli(`${rotulo} ${tag}`);
  const admin = await administradorCli(request, barbearia.codigo, `Admin ${rotulo} ${tag}`);
  const { acesso } = await criarSessao(request, undefined, admin.email);
  await entrarPelaTela(page, admin.email);
  await expect(page).toHaveURL(/\/area$/);
  return { barbeariaId: admin.barbeariaId, acesso, codigo: barbearia.codigo };
}

function cabecalhos(admin: Admin) {
  return { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId };
}

/** Cliente criado pela API (dado de partida). */
async function criarClienteApi(
  request: APIRequestContext,
  admin: Admin,
  corpo: Record<string, unknown>,
): Promise<Cliente> {
  const r = await request.post(`${API}/v1/clientes`, { headers: cabecalhos(admin), data: corpo });
  expect(r.status()).toBe(201);
  const json = (await r.json()) as { id: string; nome: string };
  return { id: json.id, nome: json.nome };
}

/** Conta comum que entra pelo código: vira cliente. Devolve o e-mail e o token. */
async function contaPorCodigo(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<{ email: string; token: string }> {
  const email = emailUnico();
  const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(cadastro.status()).toBe(201);
  const login = await entrar(request, email, undefined, ipUnico());
  expect(login.status()).toBe(200);
  const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
  const vinculo = await request.post(`${API}/v1/vinculos`, {
    headers: comAcesso(tokenAcesso),
    data: { codigo },
  });
  expect(vinculo.status()).toBe(201);
  return { email, token: tokenAcesso };
}

async function papelDaConta(request: APIRequestContext, admin: Admin, nome: string, papel: string) {
  const lista = await request.get(`${API}/v1/acessos`, { headers: cabecalhos(admin) });
  const itens = ((await lista.json()) as { itens: { id: string; nome: string }[] }).itens;
  const vinculo = itens.find((i) => i.nome === nome);
  expect(vinculo).toBeDefined();
  const r = await request.patch(`${API}/v1/acessos/${vinculo!.id}`, {
    headers: cabecalhos(admin),
    data: { papel },
  });
  expect(r.status()).toBe(200);
}

/** Linha da lista do cliente pelo nome (não depende da ordem). */
function linha(page: Page, nome: string) {
  return page.getByRole('listitem').filter({ hasText: nome });
}

test.describe('web: clientes (spec 0009, fatia 6)', () => {
  test('vazio: orienta a cadastrar o primeiro cliente', async ({ page, request }) => {
    await prepararAdmin(page, request, 'Clientes vazio');
    await page.goto('/area/clientes');
    await expect(page.getByRole('heading', { name: 'Nenhum cliente' })).toBeVisible();
    await page.getByRole('link', { name: 'Cadastrar o primeiro cliente' }).click();
    await expect(page).toHaveURL(/\/area\/clientes\/novo$/);
  });

  test('criar com todos os campos; a lista mostra o CPF mascarado e não o completo', async ({
    page,
    request,
  }) => {
    await prepararAdmin(page, request, 'Clientes criar');
    const cpf = gerarCpf();
    const nome = `Cliente Tela ${randomUUID().slice(0, 6)}`;
    await page.goto('/area/clientes/novo');
    await page.getByLabel('Nome', { exact: true }).fill(nome);
    await page.getByLabel('Telefone (opcional)').fill('(11) 98888-7777');
    await page.getByLabel('E-mail (opcional)').fill(`tela.${randomUUID()}@exemplo.invalid`);
    await page.getByLabel('CPF (opcional)').fill(pontuarCpf(cpf));
    await page.getByLabel('Data de nascimento (opcional)').fill('1990-05-01');
    await page.getByRole('button', { name: 'Criar cliente' }).click();

    await expect(page).toHaveURL(/\/area\/clientes\?aviso=criado$/);
    await expect(page.getByText('Cliente criado.', { exact: true })).toBeVisible();
    await expect(linha(page, nome)).toContainText(`CPF ***.***.***-${cpf.slice(-2)}`);
    await expect(linha(page, nome)).toContainText('(11) 98888-7777');
    await expect(page.locator('body')).not.toContainText(pontuarCpf(cpf));
    await expect(page.locator('body')).not.toContainText(cpf);
  });

  test('CPF repetido: 409 aparece no campo; formato inválido: 400 no campo', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes erros');
    const cpf = gerarCpf();
    await criarClienteApi(request, admin, { nome: 'Dono do CPF', cpf: pontuarCpf(cpf) });

    await page.goto('/area/clientes/novo');
    await page.getByLabel('Nome', { exact: true }).fill('Repetido');
    await page.getByLabel('CPF (opcional)').fill(pontuarCpf(cpf));
    await page.getByRole('button', { name: 'Criar cliente' }).click();
    await expect(page.getByText(MSG_CPF_REPETIDO)).toBeVisible();
    await expect(page).toHaveURL(/\/area\/clientes\/novo$/);

    await page.getByLabel('Nome', { exact: true }).fill('Email Ruim');
    await page.getByLabel('CPF (opcional)').fill('');
    await page.getByLabel('E-mail (opcional)').fill('sem-arroba');
    await page.getByRole('button', { name: 'Criar cliente' }).click();
    await expect(page.getByText('Informe um e-mail válido.')).toBeVisible();
    await expect(page).toHaveURL(/\/area\/clientes\/novo$/);
  });

  test('nome vazio aparece junto do campo, sem sair da tela', async ({ page, request }) => {
    await prepararAdmin(page, request, 'Clientes nome vazio');
    await page.goto('/area/clientes/novo');
    await page.getByRole('button', { name: 'Criar cliente' }).click();
    await expect(page.getByText('Informe o nome do cliente.')).toBeVisible();
    await expect(page).toHaveURL(/\/area\/clientes\/novo$/);
  });

  test('detalhe mostra o CPF completo, a data formatada e o telefone', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes detalhe');
    const cpf = gerarCpf();
    const nome = `Detalhe ${randomUUID().slice(0, 6)}`;
    const cliente = await criarClienteApi(request, admin, {
      nome,
      cpf: pontuarCpf(cpf),
      telefone: '(11) 98888-7777',
      dataNascimento: '1990-05-01',
    });
    await page.goto('/area/clientes');
    await linha(page, nome)
      .getByRole('link', { name: `Ver cliente ${nome}` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/area/clientes/${cliente.id}$`));
    await expect(page.getByRole('heading', { name: nome })).toBeVisible();
    await expect(page.getByText(pontuarCpf(cpf))).toBeVisible();
    await expect(page.getByText('01/05/1990')).toBeVisible();
    await expect(page.getByText('(11) 98888-7777')).toBeVisible();
  });

  test('editar envia PATCH só do que mudou; limpar um opcional envia null', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes editar');
    const nome = `Editar ${randomUUID().slice(0, 6)}`;
    const cliente = await criarClienteApi(request, admin, {
      nome,
      telefone: '(11) 98888-7777',
      email: `editar.${randomUUID()}@exemplo.invalid`,
    });

    await page.goto(`/area/clientes/${cliente.id}/editar`);
    await page.getByLabel('Telefone (opcional)').fill('(11) 97777-6666');
    const pedido = page.waitForRequest(
      (r) => r.method() === 'PATCH' && r.url().endsWith(`/v1/clientes/${cliente.id}`),
    );
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    expect(Object.keys((await pedido).postDataJSON() as object)).toEqual(['telefone']);
    await expect(page).toHaveURL(new RegExp(`/area/clientes/${cliente.id}\\?aviso=alterado$`));
    await expect(page.getByText('Cliente atualizado.', { exact: true })).toBeVisible();

    await page.goto(`/area/clientes/${cliente.id}/editar`);
    await page.getByLabel('E-mail (opcional)').fill('');
    const limpar = page.waitForRequest(
      (r) => r.method() === 'PATCH' && r.url().endsWith(`/v1/clientes/${cliente.id}`),
    );
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    expect((await limpar).postDataJSON()).toEqual({ email: null });
  });

  test('desativar pede confirmação com o aviso; reativar volta ao ativo', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes ativacao');
    const nome = `Ativa ${randomUUID().slice(0, 6)}`;
    await criarClienteApi(request, admin, { nome });
    await page.goto('/area/clientes');

    await page.getByRole('button', { name: `Desativar cliente ${nome}` }).click();
    await expect(page.getByText(ADVERTENCIA)).toBeVisible();
    await page.getByRole('button', { name: `Confirmar desativação de cliente ${nome}` }).click();
    await expect(page.getByText(`Cliente ${nome} desativado.`, { exact: true })).toBeVisible();
    await expect(linha(page, nome)).toContainText('Inativo');

    await page.getByRole('button', { name: `Ativar cliente ${nome}` }).click();
    await expect(page.getByText(`Cliente ${nome} ativado.`, { exact: true })).toBeVisible();
    await expect(linha(page, nome)).toContainText('Ativo');
  });

  test('busca por nome, telefone e e-mail; o termo nunca vai para a URL; "Nada encontrado"', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes busca');
    const tag = randomUUID().slice(0, 8);
    const porNome = await criarClienteApi(request, admin, {
      nome: `Busca ${tag} Ana`,
      telefone: '(11) 98888-7777',
    });
    const porEmail = await criarClienteApi(request, admin, {
      nome: `Outro ${tag}`,
      email: `contato.${tag}@exemplo.invalid`,
    });
    const outro = await criarClienteApi(request, admin, { nome: 'Fora da busca' });
    await page.goto('/area/clientes');

    const campo = page.getByLabel('Buscar por nome, telefone ou e-mail');
    await campo.fill(tag);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(linha(page, porNome.nome)).toBeVisible();
    await expect(linha(page, porEmail.nome)).toBeVisible();
    await expect(linha(page, outro.nome)).toHaveCount(0);
    expect(page.url()).not.toContain(tag);

    await campo.fill('98888-7777');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(linha(page, porNome.nome)).toBeVisible();
    await expect(linha(page, porEmail.nome)).toHaveCount(0);

    await campo.fill(`contato.${tag}`);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(linha(page, porEmail.nome)).toBeVisible();
    await expect(linha(page, porNome.nome)).toHaveCount(0);

    await campo.fill(`inexistente-${tag}`);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByRole('heading', { name: 'Nada encontrado' })).toBeVisible();
    expect(page.url()).not.toContain(tag);
  });

  test('filtro Estado mostra só os inativos na URL', async ({ page, request }) => {
    const admin = await prepararAdmin(page, request, 'Clientes estado');
    const ativo = await criarClienteApi(request, admin, {
      nome: `Ativo ${randomUUID().slice(0, 6)}`,
    });
    const inativo = await criarClienteApi(request, admin, {
      nome: `Inativo ${randomUUID().slice(0, 6)}`,
    });
    await request.patch(`${API}/v1/clientes/${inativo.id}`, {
      headers: cabecalhos(admin),
      data: { ativo: false },
    });
    await page.goto('/area/clientes');
    await page.getByLabel('Estado').selectOption('inativos');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page).toHaveURL(/estado=inativos/);
    await expect(linha(page, inativo.nome)).toBeVisible();
    await expect(linha(page, ativo.nome)).toHaveCount(0);
  });

  test('paginação: 21 clientes em 2 páginas', async ({ page, request }) => {
    const admin = await prepararAdmin(page, request, 'Clientes paginacao');
    const tag = randomUUID().slice(0, 6);
    for (let i = 1; i <= 21; i++) {
      await criarClienteApi(request, admin, { nome: `Pag ${tag} ${String(i).padStart(2, '0')}` });
    }
    await page.goto('/area/clientes');
    const nav = page.getByRole('navigation', { name: 'Paginação dos clientes' });
    await expect(page.getByRole('listitem').filter({ hasText: `Pag ${tag}` })).toHaveCount(20);
    await page.getByRole('link', { name: 'Próxima página' }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(page.getByRole('listitem').filter({ hasText: `Pag ${tag}` })).toHaveCount(1);
    await expect(nav).toBeVisible();
  });

  test('descartar alterações pede confirmação: recusar mantém a edição; aceitar volta', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes descarte');
    const cliente = await criarClienteApi(request, admin, {
      nome: `Descarte ${randomUUID().slice(0, 6)}`,
    });
    await page.goto(`/area/clientes/${cliente.id}/editar`);
    await page.getByLabel('Nome', { exact: true }).fill('Mudado sem salvar');

    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page).toHaveURL(/\/editar$/);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Mudado sem salvar');

    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page).toHaveURL(new RegExp(`/area/clientes/${cliente.id}$`));
  });

  test('erro de rede na lista mostra "Tentar novamente", que recarrega', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes rede');
    const nome = `Rede ${randomUUID().slice(0, 6)}`;
    await criarClienteApi(request, admin, { nome });

    await page.route(/\/v1\/clientes(\?|$)/, (rota) => rota.abort());
    await page.goto('/area/clientes');
    await expect(
      page.getByRole('heading', { name: 'Não foi possível carregar os clientes' }),
    ).toBeVisible();
    await page.unroute(/\/v1\/clientes(\?|$)/);
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(linha(page, nome)).toBeVisible();
  });

  test('id inexistente mostra "Cliente não encontrado" com volta à lista', async ({
    page,
    request,
  }) => {
    await prepararAdmin(page, request, 'Clientes 404');
    await page.goto(`/area/clientes/${UUID_INEXISTENTE}`);
    await expect(page.getByRole('heading', { name: 'Cliente não encontrado' })).toBeVisible();
    await page.getByRole('link', { name: 'Voltar para Clientes' }).click();
    await expect(page).toHaveURL(/\/area\/clientes$/);
  });

  test('cliente da barbearia: "Acesso restrito" e sem o link Clientes no menu', async ({
    page,
    browser,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes papel cliente');
    const nome = `Conta Cliente ${randomUUID().slice(0, 6)}`;
    const conta = await contaPorCodigo(request, admin.codigo, nome);

    const contexto = await browser.newContext();
    try {
      const outra = await contexto.newPage();
      await usarIpUnico(outra);
      await entrarPelaTela(outra, conta.email);
      await expect(outra).toHaveURL(/\/area$/);
      await outra.goto('/area/clientes');
      await expect(outra.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
      await expect(outra.getByRole('link', { name: 'Clientes', exact: true })).toHaveCount(0);
    } finally {
      await contexto.close();
    }
  });

  test('barbeiro da barbearia: "Acesso restrito" e sem o link Clientes no menu', async ({
    page,
    browser,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Clientes papel barbeiro');
    const nome = `Conta Barbeiro ${randomUUID().slice(0, 6)}`;
    const conta = await contaPorCodigo(request, admin.codigo, nome);
    await papelDaConta(request, admin, nome, 'barbeiro');

    const contexto = await browser.newContext();
    try {
      const outra = await contexto.newPage();
      await usarIpUnico(outra);
      await entrarPelaTela(outra, conta.email);
      await expect(outra).toHaveURL(/\/area$/);
      await outra.goto('/area/clientes');
      await expect(outra.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
      await expect(outra.getByRole('link', { name: 'Clientes', exact: true })).toHaveCount(0);
    } finally {
      await contexto.close();
    }
  });
});
