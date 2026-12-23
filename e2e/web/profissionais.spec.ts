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

// Telas de profissionais (spec 0007, fatia 7). Dados FICTÍCIOS. Uma barbearia por teste, criada pela CLI;
// dados de partida pela API; a interação é pela tela. Os textos são os da própria tela.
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

/** Conta comum cadastrada pela API e vinculada à barbearia como cliente (pelo código de entrada). */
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

/** Conta comum cadastrada pela API, sem vínculo nenhum na barbearia (vira barbeiro ao ser associada). */
async function contaSemVinculo(request: APIRequestContext, nome: string): Promise<string> {
  const email = emailUnico();
  const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(cadastro.status()).toBe(201);
  return email;
}

// Preparação pela API (não é o foco destes testes).
async function criarServicoApi(
  request: APIRequestContext,
  admin: Admin,
  nome: string,
): Promise<string> {
  const categoria = await request.post(`${API}/v1/categorias-servico`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: { nome: `Cat ${nome}` },
  });
  expect(categoria.status(), `categoria de ${nome}`).toBe(201);
  const categoriaId = ((await categoria.json()) as { id: string }).id;
  const r = await request.post(`${API}/v1/servicos`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: {
      categoriaId,
      nome,
      precoCentavos: 4500,
      duracaoMinutos: 30,
      tempoAdicionalMinutos: 0,
    },
  });
  expect(r.status(), `serviço ${nome}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

async function criarProfissionalApi(
  request: APIRequestContext,
  admin: Admin,
  nomeExibicao: string,
  servicoIds: string[] = [],
): Promise<string> {
  const r = await request.post(`${API}/v1/profissionais`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: { nomeExibicao, servicoIds },
  });
  expect(r.status(), `profissional ${nomeExibicao}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

async function desativarApi(request: APIRequestContext, admin: Admin, id: string): Promise<void> {
  const r = await request.patch(`${API}/v1/profissionais/${id}`, {
    headers: { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId },
    data: { ativo: false },
  });
  expect(r.status()).toBe(200);
}

/** Linha da lista de profissionais que contém o nome exato (o texto da linha é o nome seguido do selo). */
function linha(page: Page, nome: string) {
  const escapado = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page
    .getByRole('list', { name: 'Profissionais' })
    .getByRole('listitem')
    .filter({ hasText: new RegExp(`^${escapado}(Ativo|Inativo)`) });
}

// Ações pela tela.
async function criarPelaTela(page: Page, nome: string, servico?: string): Promise<void> {
  await page.goto('/area/profissionais/novo');
  await page.getByLabel('Nome de exibição').fill(nome);
  if (servico) await page.getByRole('checkbox', { name: servico, exact: true }).check();
  await page.getByRole('button', { name: 'Criar profissional' }).click();
  await expect(page).toHaveURL(/\/area\/profissionais\?aviso=criado$/);
}

test.describe('web: profissionais (spec 0007, fatia 7)', () => {
  test('criar com serviço marcado e editar: troca o nome e a lista de serviços', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Criar e editar');
    await criarServicoApi(request, admin, 'Corte criar');
    await criarServicoApi(request, admin, 'Barba criar');

    await criarPelaTela(page, 'Ana Criada', 'Corte criar');
    await expect(
      page.getByRole('status').filter({ hasText: 'Profissional criado.' }),
    ).toBeVisible();
    await expect(linha(page, 'Ana Criada')).toContainText('Serviços: Corte criar');
    await expect(linha(page, 'Ana Criada')).toContainText('Sem conta');

    await page.getByRole('link', { name: 'Editar profissional Ana Criada', exact: true }).click();
    await page.getByLabel('Nome de exibição').fill('Ana Editada');
    await page.getByRole('checkbox', { name: 'Corte criar', exact: true }).uncheck();
    await page.getByRole('checkbox', { name: 'Barba criar', exact: true }).check();
    await page.getByRole('button', { name: 'Salvar alterações' }).click();

    await expect(page).toHaveURL(/\/area\/profissionais\?aviso=alterado$/);
    await expect(
      page.getByRole('status').filter({ hasText: 'Profissional atualizado.' }),
    ).toBeVisible();
    await expect(linha(page, 'Ana Editada')).toContainText('Serviços: Barba criar');
    await expect(linha(page, 'Ana Criada')).toHaveCount(0);
  });

  test('desativar pede confirmação na linha; inativo some dos ativos e volta ao ativar', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Desativar ativar');
    await criarProfissionalApi(request, admin, 'Bruno Ativo');

    await page.goto('/area/profissionais');
    await page.getByRole('button', { name: 'Desativar profissional Bruno Ativo' }).click();
    await page
      .getByRole('button', { name: 'Confirmar desativação de profissional Bruno Ativo' })
      .click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Profissional Bruno Ativo desativado.' }),
    ).toBeVisible();
    await expect(linha(page, 'Bruno Ativo')).toContainText('Inativo');

    await page.getByRole('button', { name: 'Ativar profissional Bruno Ativo' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Profissional Bruno Ativo ativado.' }),
    ).toBeVisible();
    await expect(linha(page, 'Bruno Ativo')).toContainText('Ativo');
  });

  test('cancelar a confirmação de desativação mantém o profissional ativo', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Cancelar desativacao');
    await criarProfissionalApi(request, admin, 'Carla Mantida');

    await page.goto('/area/profissionais');
    await page.getByRole('button', { name: 'Desativar profissional Carla Mantida' }).click();
    await page
      .getByRole('button', { name: 'Cancelar desativação de profissional Carla Mantida' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Desativar profissional Carla Mantida' }),
    ).toBeVisible();
    await expect(linha(page, 'Carla Mantida')).toContainText('Ativo');
  });

  test('sem serviços: o formulário orienta a cadastrar um e a linha diz "Sem serviços"', async ({
    page,
    request,
  }) => {
    await prepararAdmin(page, request, 'Sem servicos');
    await page.goto('/area/profissionais/novo');
    await expect(
      page.getByText('Nenhum serviço disponível. Cadastre um serviço ativo para marcá-lo aqui.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para Serviços' })).toBeVisible();

    await criarPelaTela(page, 'Dani Sem Servico');
    await expect(linha(page, 'Dani Sem Servico')).toContainText('Sem serviços');
  });

  test('nome vazio aparece junto do campo, que recebe o foco; o formulário não sai da tela', async ({
    page,
    request,
  }) => {
    await prepararAdmin(page, request, 'Nome vazio');
    await page.goto('/area/profissionais/novo');
    await page.getByRole('button', { name: 'Criar profissional' }).click();
    await expect(page.getByText('Informe o nome do profissional.')).toBeVisible();
    await expect(page.getByLabel('Nome de exibição')).toBeFocused();
    await expect(page).toHaveURL(/\/area\/profissionais\/novo$/);
  });

  test('associar: e-mail sem conta mostra o aviso orientador junto do campo', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Email sem conta');
    const id = await criarProfissionalApi(request, admin, 'Erico Sem Conta');

    await page.goto(`/area/profissionais/${id}`);
    await page.getByLabel('E-mail da conta').fill(emailUnico());
    await page.getByRole('button', { name: 'Associar conta' }).click();
    await expect(
      page.getByText('Não há conta com este e-mail. Peça à pessoa para se cadastrar antes.'),
    ).toBeVisible();
    await expect(page.getByLabel('E-mail da conta')).toHaveAttribute('aria-invalid', 'true');
  });

  test('associar: conta de cliente é recusada com 409 orientando a mudar o papel em Acessos', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Conta de cliente');
    const id = await criarProfissionalApi(request, admin, 'Fabio Cliente');
    const emailCliente = await clienteNaBarbearia(request, admin.codigo, 'Cliente Conta');

    await page.goto(`/area/profissionais/${id}`);
    await page.getByLabel('E-mail da conta').fill(emailCliente);
    await page.getByRole('button', { name: 'Associar conta' }).click();
    await expect(
      page.getByText(
        'Esta conta é de cliente ou administrador nesta barbearia. Mude o papel em Acessos antes.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Associar conta' })).toBeVisible();
  });

  test('associar e remover a conta: confirmação avisa a perda de acesso; reassociar volta o formulário', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Associar remover');
    const id = await criarProfissionalApi(request, admin, 'Gabi Conta');
    const email = await contaSemVinculo(request, 'Pessoa Barbeira');

    await page.goto(`/area/profissionais/${id}`);
    await page.getByLabel('E-mail da conta').fill(email);
    await page.getByRole('button', { name: 'Associar conta' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Conta associada.' })).toBeVisible();
    await expect(page.getByText('Há uma conta associada a este profissional.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remover associação' })).toBeFocused();

    await page.getByRole('button', { name: 'Remover associação' }).click();
    await expect(page.getByText(/perde todo o acesso a/)).toBeVisible();
    await expect(page.getByText(/é preciso associar de novo ou reativar em Acessos/)).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar remoção' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Associação removida.' }),
    ).toBeVisible();
    await expect(page.getByLabel('E-mail da conta')).toBeVisible();
    // Reassociar devolve o formulário e a associação volta a valer.
    await page.getByLabel('E-mail da conta').fill(email);
    await page.getByRole('button', { name: 'Associar conta' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Conta associada.' })).toBeVisible();
  });

  test('filtros por busca, serviço e estado na URL', async ({ page, request }) => {
    const admin = await prepararAdmin(page, request, 'Filtros profissionais');
    const corte = await criarServicoApi(request, admin, 'Corte filtro');
    const barba = await criarServicoApi(request, admin, 'Barba filtro');
    await criarProfissionalApi(request, admin, 'Ana Filtro', [corte]);
    await criarProfissionalApi(request, admin, 'Bruno Filtro', [barba]);
    const inativa = await criarProfissionalApi(request, admin, 'Carla Filtro');
    await desativarApi(request, admin, inativa);

    await page.goto('/area/profissionais');
    await page.getByRole('searchbox', { name: 'Buscar por nome' }).fill('filtro');
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(page).toHaveURL(/busca=filtro/);
    await expect(linha(page, 'Ana Filtro')).toBeVisible();
    await expect(linha(page, 'Bruno Filtro')).toBeVisible();
    await expect(linha(page, 'Carla Filtro')).toBeVisible();

    await page
      .getByRole('combobox', { name: 'Filtrar por serviço' })
      .selectOption({ label: 'Barba filtro' });
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(page).toHaveURL(/servicoId=/);
    await expect(linha(page, 'Ana Filtro')).toHaveCount(0);
    await expect(linha(page, 'Bruno Filtro')).toBeVisible();

    await page
      .getByRole('combobox', { name: 'Filtrar por serviço' })
      .selectOption({ label: 'Todos os serviços' });
    await page.getByRole('combobox', { name: 'Estado' }).selectOption({ label: 'Inativos' });
    await page.getByRole('searchbox', { name: 'Buscar por nome' }).fill('');
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(page).toHaveURL(/estado=inativos/);
    await expect(linha(page, 'Carla Filtro')).toBeVisible();
    await expect(linha(page, 'Ana Filtro')).toHaveCount(0);

    await page.getByRole('link', { name: 'Limpar filtros' }).click();
    await expect(page).toHaveURL(/\/area\/profissionais$/);
  });

  test('paginação de 21 profissionais em 2 páginas', async ({ page, request }) => {
    const admin = await prepararAdmin(page, request, 'Paginacao profissionais');
    for (let i = 1; i <= 21; i++) {
      await criarProfissionalApi(request, admin, `Paginado ${String(i).padStart(2, '0')}`);
    }

    await page.goto('/area/profissionais?busca=Paginado');
    await expect(page.getByText('Página 1 de 2')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Profissionais' }).getByRole('listitem'),
    ).toHaveCount(20);
    await page.getByRole('link', { name: 'Próxima página' }).click();
    await expect(page.getByText('Página 2 de 2')).toBeVisible();
    await expect(linha(page, 'Paginado 21')).toBeVisible();
  });

  test('cancelar com alterações pede confirmação: recusar mantém a edição; aceitar descarta', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Cancelar edicao profissional');
    await criarProfissionalApi(request, admin, 'Hugo Cancelar');

    await page.goto('/area/profissionais');
    await page
      .getByRole('link', { name: 'Editar profissional Hugo Cancelar', exact: true })
      .click();
    await page.getByLabel('Nome de exibição').fill('Mudado sem salvar');

    page.once('dialog', (dialogo) => void dialogo.dismiss());
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(page).toHaveURL(/\/area\/profissionais\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel('Nome de exibição')).toHaveValue('Mudado sem salvar');

    page.once('dialog', (dialogo) => void dialogo.accept());
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(page).toHaveURL(/\/area\/profissionais$/);
    await expect(linha(page, 'Hugo Cancelar')).toBeVisible();
  });

  test('erro de rede na lista mostra "Tentar novamente", que recarrega quando a rede volta', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Erro de rede profissionais');
    await criarProfissionalApi(request, admin, 'Iago Rede');

    await page.route(/\/v1\/profissionais(\?|$)/, (rota) => rota.abort());
    await page.goto('/area/profissionais');
    await expect(
      page.getByRole('heading', { name: 'Não foi possível carregar os profissionais' }),
    ).toBeVisible();

    await page.unroute(/\/v1\/profissionais(\?|$)/);
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(linha(page, 'Iago Rede')).toBeVisible();
  });

  test('id inexistente mostra "Profissional não encontrado"', async ({ page, request }) => {
    await prepararAdmin(page, request, 'Inexistente profissional');
    await page.goto(`/area/profissionais/${UUID_INEXISTENTE}`);
    await expect(page.getByRole('heading', { name: 'Profissional não encontrado' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voltar para Profissionais' })).toBeVisible();
  });

  test('cliente: menu sem Profissionais e telas com "Acesso restrito"', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Cliente sem acesso profissionais');
    const emailCliente = await clienteNaBarbearia(request, admin.codigo, 'Cliente Restrito Prof');
    await page.context().clearCookies();
    await entrarPelaTela(page, emailCliente);
    await expect(page).toHaveURL(/\/area$/);

    await expect(
      page
        .getByRole('navigation', { name: 'Área da conta' })
        .getByRole('link', { name: 'Profissionais', exact: true }),
    ).toHaveCount(0);

    for (const caminho of ['/area/profissionais', '/area/profissionais/novo']) {
      await page.goto(caminho);
      await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
    }
  });

  test('formulário só por teclado: nome, marcar serviço com espaço e criar com Enter', async ({
    page,
    request,
  }) => {
    const admin = await prepararAdmin(page, request, 'Teclado profissional');
    await criarServicoApi(request, admin, 'Corte teclado');

    await page.goto('/area/profissionais/novo');
    await page.getByLabel('Nome de exibição').focus();
    await page.keyboard.type('Teclado Pro');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('checkbox', { name: 'Corte teclado', exact: true })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByRole('checkbox', { name: 'Corte teclado', exact: true })).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Criar profissional' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/area\/profissionais\?aviso=criado$/);
    await expect(linha(page, 'Teclado Pro')).toContainText('Serviços: Corte teclado');
  });
});
