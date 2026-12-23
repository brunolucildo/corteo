import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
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

// Telas de serviços e categorias (spec 0006, fatias 5 e 6). Dados FICTÍCIOS. Uma barbearia por teste,
// criada pela CLI; dados de partida pela API; a interação é pela tela. Os textos são os da própria tela.
const CABECALHO = 'X-Barbearia';
const UUID_INEXISTENTE = '99999999-9999-4999-8999-999999999999';

interface Admin {
  barbeariaId: string;
  acesso: string;
  codigo: string;
}

/** Barbearia nova com administrador logado pela tela (com barbearia única, ela já fica selecionada). */
async function prepararAdmin(
  page: Page,
  request: APIRequestContext,
  rotulo: string,
): Promise<Admin> {
  await usarIpUnico(page);
  const tag = emailUnico().slice(0, 8);
  const barbearia = await criarBarbeariaCli(`${rotulo} ${tag}`);
  const admin = await administradorCli(request, barbearia.codigo, `Admin ${rotulo} ${tag}`);
  const { acesso } = await criarSessao(request, undefined, admin.email);
  await entrarPelaTela(page, admin.email);
  await expect(page).toHaveURL(/\/area$/);
  return { barbeariaId: admin.barbeariaId, acesso, codigo: barbearia.codigo };
}

/** Cliente vinculado à barbearia pelo código; devolve o e-mail para entrar pela tela. */
async function clienteNaBarbearia(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<string> {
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
  return email;
}

// Preparação pela API (não é o foco destes testes).
async function criarCategoriaApi(
  request: APIRequestContext,
  admin: Admin,
  nome: string,
): Promise<string> {
  const r = await request.post(`${API}/v1/categorias-servico`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: { nome },
  });
  expect(r.status(), `categoria ${nome}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

async function criarServicoApi(
  request: APIRequestContext,
  admin: Admin,
  categoriaId: string,
  nome: string,
  precoCentavos = 4500,
): Promise<string> {
  const r = await request.post(`${API}/v1/servicos`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: {
      categoriaId,
      nome,
      precoCentavos,
      duracaoMinutos: 30,
      tempoAdicionalMinutos: 0,
    },
  });
  expect(r.status(), `serviço ${nome}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

async function alterarApi(
  request: APIRequestContext,
  admin: Admin,
  caminho: string,
  corpo: Record<string, unknown>,
): Promise<void> {
  const r = await request.patch(`${API}${caminho}`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: corpo,
  });
  expect(r.status(), `PATCH ${caminho}`).toBe(200);
}

// Ações pela tela.
async function criarServicoPelaTela(
  page: Page,
  dados: { nome: string; categoria: string; preco?: string; duracao?: string },
): Promise<void> {
  await page.goto('/area/servicos/novo');
  await page.getByLabel('Nome', { exact: true }).fill(dados.nome);
  await page.getByLabel('Categoria', { exact: true }).selectOption({ label: dados.categoria });
  await page.getByLabel('Preço (R$)').fill(dados.preco ?? '45,00');
  await page.getByLabel('Duração (minutos)').fill(dados.duracao ?? '30');
  await page.getByRole('button', { name: 'Criar serviço' }).click();
}

async function criarCategoriaPelaTela(page: Page, nome: string): Promise<void> {
  await page.goto('/area/categorias');
  await page.getByLabel('Nome da categoria').fill(nome);
  await page.getByRole('button', { name: 'Criar categoria' }).click();
}

/** Linha da lista (categoria ou serviço) que contém o texto exato do nome. */
function linha(page: Page, nome: string) {
  const escapado = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // O texto da linha é o nome seguido do selo (Ativo/Inativo/Ativa/Inativa).
  return page
    .getByRole('listitem')
    .filter({ hasText: new RegExp(`^${escapado}(Ativo|Inativo|Ativa|Inativa)`) });
}

test.describe('web: categorias (fatia 5)', () => {
  test('criar, editar, desativar e ativar categoria', async ({ page, request }) => {
    await prepararAdmin(page, request, 'Categorias CRUD');
    await page.goto('/area/categorias');
    await expect(page.getByRole('heading', { level: 1, name: 'Categorias' })).toBeVisible();

    await criarCategoriaPelaTela(page, 'Cabelo web');
    await expect(
      page.getByRole('status').filter({ hasText: 'Categoria Cabelo web criada.' }),
    ).toBeVisible();
    await expect(linha(page, 'Cabelo web').getByText('Ativa', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Editar categoria Cabelo web', exact: true }).click();
    await page.getByLabel('Novo nome de Cabelo web').fill('Cabelo editado');
    await page
      .getByRole('button', { name: 'Salvar nome da categoria Cabelo web', exact: true })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Categoria Cabelo editado atualizada.' }),
    ).toBeVisible();

    await page
      .getByRole('button', { name: 'Desativar categoria Cabelo editado', exact: true })
      .click();
    await page
      .getByRole('button', {
        name: 'Confirmar desativação de categoria Cabelo editado',
        exact: true,
      })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Categoria Cabelo editado desativada.' }),
    ).toBeVisible();
    await expect(linha(page, 'Cabelo editado').getByText('Inativa', { exact: true })).toBeVisible();

    await page
      .getByRole('button', { name: 'Ativar categoria Cabelo editado', exact: true })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Categoria Cabelo editado ativada.' }),
    ).toBeVisible();
  });

  test('nome duplicado (caixa diferente) aparece no campo ao criar e na linha ao editar', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Categorias duplicada');
    await criarCategoriaApi(request, admin, 'Barba dup');
    await criarCategoriaApi(request, admin, 'Bigode dup');

    await criarCategoriaPelaTela(page, 'BARBA DUP');
    await expect(page.getByText('Já existe uma categoria ativa com este nome.')).toBeVisible();

    await page.getByRole('button', { name: 'Editar categoria Bigode dup', exact: true }).click();
    await page.getByLabel('Novo nome de Bigode dup').fill('barba DUP');
    await page
      .getByRole('button', { name: 'Salvar nome da categoria Bigode dup', exact: true })
      .click();
    await expect(
      linha(page, 'Bigode dup').getByRole('alert').filter({
        hasText: 'Já existe uma categoria ativa com este nome.',
      }),
    ).toBeVisible();
  });

  test('desativar categoria com serviços ativos é recusado na linha', async ({ page, request }) => {
    const admin = await prepararAdmin(page, request, 'Categoria em uso');
    const categoria = await criarCategoriaApi(request, admin, 'Cabelo em uso');
    await criarServicoApi(request, admin, categoria, 'Corte em uso');

    await page.goto('/area/categorias');
    await page
      .getByRole('button', { name: 'Desativar categoria Cabelo em uso', exact: true })
      .click();
    await page
      .getByRole('button', {
        name: 'Confirmar desativação de categoria Cabelo em uso',
        exact: true,
      })
      .click();
    await expect(
      linha(page, 'Cabelo em uso').getByRole('alert').filter({
        hasText: 'Há serviços ativos nesta categoria. Desative-os ou mude-os de categoria antes.',
      }),
    ).toBeVisible();
    await expect(linha(page, 'Cabelo em uso').getByText('Ativa', { exact: true })).toBeVisible();
  });
});

test.describe('web: serviços (fatia 6)', () => {
  test('criar e editar serviço; preço em reais aparece formatado na lista', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Servicos CRUD');
    await criarCategoriaApi(request, admin, 'Cabelo servicos');

    await criarServicoPelaTela(page, { nome: 'Corte web', categoria: 'Cabelo servicos' });
    await expect(page).toHaveURL(/\/area\/servicos\?aviso=criado/);
    await expect(page.getByRole('status').filter({ hasText: 'Serviço criado.' })).toBeVisible();
    await expect(linha(page, 'Corte web')).toContainText(/R\$\s45,00/);

    await page.getByRole('link', { name: 'Editar serviço Corte web', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Editar serviço' })).toBeVisible();
    await page.getByLabel('Preço (R$)').fill('50,00');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Serviço atualizado.' })).toBeVisible();
    await expect(linha(page, 'Corte web')).toContainText(/R\$\s50,00/);

    await page.getByRole('button', { name: 'Desativar serviço Corte web', exact: true }).click();
    await page
      .getByRole('button', { name: 'Confirmar desativação de serviço Corte web', exact: true })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Serviço Corte web desativado.' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Ativar serviço Corte web', exact: true }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Serviço Corte web ativado.' }),
    ).toBeVisible();
  });

  test('reativar serviço cuja categoria está inativa é recusado na linha', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Reativacao');
    const categoria = await criarCategoriaApi(request, admin, 'Cabelo reativacao');
    const servico = await criarServicoApi(request, admin, categoria, 'Corte reativacao');
    await alterarApi(request, admin, `/v1/servicos/${servico}`, { ativo: false });
    await alterarApi(request, admin, `/v1/categorias-servico/${categoria}`, { ativa: false });

    await page.goto('/area/servicos');
    await page
      .getByRole('button', { name: 'Ativar serviço Corte reativacao', exact: true })
      .click();
    await expect(
      linha(page, 'Corte reativacao').getByRole('alert').filter({
        hasText: 'A categoria deste serviço está inativa.',
      }),
    ).toBeVisible();
  });

  test('nome duplicado e preço inválido aparecem junto do campo; sem erro, o formulário não sai da tela', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Validacao servico');
    const categoria = await criarCategoriaApi(request, admin, 'Cabelo validacao');
    await criarServicoApi(request, admin, categoria, 'Corte dup');

    await criarServicoPelaTela(page, { nome: 'CORTE DUP', categoria: 'Cabelo validacao' });
    await expect(page.getByText('Já existe um serviço ativo com este nome.')).toBeVisible();
    await expect(page).toHaveURL(/\/area\/servicos\/novo$/);

    await page.getByLabel('Nome', { exact: true }).fill('Outro corte');
    await page.getByLabel('Preço (R$)').fill('45,999');
    await page.getByRole('button', { name: 'Criar serviço' }).click();
    await expect(page.getByText('Informe o preço em reais, como 45,00.')).toBeVisible();
    await expect(page).toHaveURL(/\/area\/servicos\/novo$/);
  });

  test('sem categoria, o cadastro orienta a criar uma primeiro (formulário e lista)', async ({
    page,
    request,
  }) => {
    await prepararAdmin(page, request, 'Sem categoria');

    await page.goto('/area/servicos/novo');
    await expect(page.getByRole('heading', { name: 'Crie uma categoria primeiro' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para Categorias' })).toBeVisible();

    await page.goto('/area/servicos');
    await expect(page.getByRole('heading', { name: 'Nenhum serviço cadastrado' })).toBeVisible();
    await expect(page.getByText('Crie uma categoria primeiro.')).toBeVisible();
  });

  test('filtros por busca, categoria e estado; paginação de 21 serviços em 2 páginas', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Filtros e pagina');
    const cabelo = await criarCategoriaApi(request, admin, 'Cabelo filtro');
    const barba = await criarCategoriaApi(request, admin, 'Barba filtro');
    await criarServicoApi(request, admin, cabelo, 'Corte filtro');
    await criarServicoApi(request, admin, barba, 'Barba filtro');
    await criarServicoApi(request, admin, barba, 'Outro item');
    const inativo = await criarServicoApi(request, admin, cabelo, 'Inativo filtro');
    await alterarApi(request, admin, `/v1/servicos/${inativo}`, { ativo: false });

    await page.goto('/area/servicos');
    await page.getByRole('searchbox', { name: 'Buscar por nome' }).fill('filtro');
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(page).toHaveURL(/busca=filtro/);
    await expect(linha(page, 'Corte filtro')).toBeVisible();
    await expect(linha(page, 'Barba filtro')).toBeVisible();
    await expect(linha(page, 'Outro item')).toHaveCount(0);

    await page
      .getByRole('combobox', { name: 'Filtrar por categoria' })
      .selectOption({ label: 'Barba filtro' });
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(linha(page, 'Corte filtro')).toHaveCount(0);
    await expect(linha(page, 'Barba filtro')).toBeVisible();

    await page.getByRole('combobox', { name: 'Estado' }).selectOption({ label: 'Inativos' });
    await page.getByRole('searchbox', { name: 'Buscar por nome' }).fill('');
    await page
      .getByRole('combobox', { name: 'Filtrar por categoria' })
      .selectOption({ label: 'Todas as categorias' });
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(linha(page, 'Inativo filtro')).toBeVisible();
    await expect(linha(page, 'Corte filtro')).toHaveCount(0);

    // Paginação: 21 serviços, 20 por página.
    for (let i = 1; i <= 21; i++) {
      await criarServicoApi(request, admin, barba, `Paginado ${String(i).padStart(2, '0')}`);
    }
    await page.goto('/area/servicos?busca=Paginado');
    await expect(page.getByText('Página 1 de 2')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Serviços' }).getByRole('listitem')).toHaveCount(
      20,
    );
    await page.getByRole('link', { name: 'Próxima página' }).click();
    await expect(page.getByText('Página 2 de 2')).toBeVisible();
    await expect(linha(page, 'Paginado 21')).toBeVisible();
  });

  test('cancelar com alterações pede confirmação: recusar mantém a edição; aceitar descarta', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Cancelar edicao');
    const categoria = await criarCategoriaApi(request, admin, 'Cabelo cancelar');
    await criarServicoApi(request, admin, categoria, 'Corte cancelar');

    await page.goto('/area/servicos');
    await page.getByRole('link', { name: 'Editar serviço Corte cancelar', exact: true }).click();
    await page.getByLabel('Nome', { exact: true }).fill('Mudado sem salvar');

    page.once('dialog', (dialogo) => void dialogo.dismiss());
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page).toHaveURL(/\/area\/servicos\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Mudado sem salvar');

    page.once('dialog', (dialogo) => void dialogo.accept());
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page).toHaveURL(/\/area\/servicos$/);
    await expect(linha(page, 'Corte cancelar')).toBeVisible();
  });

  test('erro de rede na lista mostra "Tentar novamente", que recarrega quando a rede volta', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Erro de rede');
    const categoria = await criarCategoriaApi(request, admin, 'Cabelo rede');
    await criarServicoApi(request, admin, categoria, 'Corte rede');

    await page.route(/\/v1\/servicos(\?|$)/, (rota) => rota.abort());
    await page.goto('/area/servicos');
    await expect(
      page.getByRole('heading', { name: 'Não foi possível carregar os serviços' }),
    ).toBeVisible();

    await page.unroute(/\/v1\/servicos(\?|$)/);
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(linha(page, 'Corte rede')).toBeVisible();
  });

  test('id inexistente mostra "Serviço não encontrado"', async ({ page, request }) => {
    await prepararAdmin(page, request, 'Inexistente');
    await page.goto(`/area/servicos/${UUID_INEXISTENTE}`);
    await expect(page.getByRole('heading', { name: 'Serviço não encontrado' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voltar para Serviços' })).toBeVisible();
  });

  test('cliente: menu sem Serviços/Categorias e telas com "Acesso restrito"', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Cliente restrito');
    const emailCliente = await clienteNaBarbearia(request, admin.codigo, 'Cliente Restrito');
    await page.context().clearCookies();
    await entrarPelaTela(page, emailCliente);
    await expect(page).toHaveURL(/\/area$/);

    await expect(
      page
        .getByRole('navigation', { name: 'Área da conta' })
        .getByRole('link', { name: 'Serviços', exact: true }),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole('navigation', { name: 'Área da conta' })
        .getByRole('link', { name: 'Categorias', exact: true }),
    ).toHaveCount(0);

    for (const caminho of ['/area/servicos', '/area/categorias']) {
      await page.goto(caminho);
      await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
    }
  });
});

test.describe('web: criação de categoria pela tela de serviço', () => {
  test('criar categoria pela tela de categorias e usá-la no novo serviço', async ({
    page,
    request,
  }) => {
    await prepararAdmin(page, request, 'Fluxo completo');
    await criarCategoriaPelaTela(page, 'Barba fluxo');
    await expect(
      page.getByRole('status').filter({ hasText: 'Categoria Barba fluxo criada.' }),
    ).toBeVisible();
    await criarServicoPelaTela(page, { nome: 'Barba completa fluxo', categoria: 'Barba fluxo' });
    await expect(page.getByRole('status').filter({ hasText: 'Serviço criado.' })).toBeVisible();
  });
});

test.describe('web: intervalo dos horários de início (spec 0012)', () => {
  test('o campo começa em 15; editar para 60 persiste ao reabrir', async ({ page, request }) => {
    const admin = await prepararAdmin(page, request, 'Servico Intervalo');
    const categoriaId = await criarCategoriaApi(request, admin, 'Cabelo intervalo');
    const id = await criarServicoApi(request, admin, categoriaId, 'Corte intervalo');
    const campo = 'Intervalo dos horários de início (minutos)';

    await page.goto(`/area/servicos/${id}`);
    await expect(page.getByLabel(campo)).toHaveValue('15');
    await page.getByLabel(campo).fill('60');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page).toHaveURL(/\/area\/servicos\?aviso=alterado$/);

    await page.goto(`/area/servicos/${id}`);
    await expect(page.getByLabel(campo)).toHaveValue('60');
  });

  test('o formulário novo começa em 15; zero é recusado junto do campo, sem salvar', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Servico Intervalo Invalido');
    const categoriaId = await criarCategoriaApi(request, admin, 'Cabelo intervalo invalido');
    const id = await criarServicoApi(request, admin, categoriaId, 'Corte intervalo invalido');
    const campo = 'Intervalo dos horários de início (minutos)';

    await page.goto('/area/servicos/novo');
    await expect(page.getByLabel(campo)).toHaveValue('15');

    await page.goto(`/area/servicos/${id}`);
    await page.getByLabel(campo).fill('0');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Informe o intervalo em minutos, de 1 a 1440.')).toBeVisible();

    await page.goto(`/area/servicos/${id}`);
    await expect(page.getByLabel(campo)).toHaveValue('15');
  });
});
