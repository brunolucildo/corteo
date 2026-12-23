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

// Horários do profissional na web (spec 0008, fatia 6). Dados FICTÍCIOS. Uma barbearia por teste, criada pela
// CLI; o profissional e a jornada de partida vêm da API; a interação é pela tela, com os textos da própria tela.
// Datas futuras (2099) e passadas só onde o teste pede. A barbearia de teste tem fuso UTC.
const CABECALHO = 'X-Barbearia';
const UUID_INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const NOMES_DOS_DIAS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

/** `2099-03-12` → `Quinta-feira, 12/03/2099` (mesma regra da tela: calendário UTC). */
function rotuloDoDia(data: string): string {
  const instante = new Date(`${data}T00:00:00Z`);
  const [ano, mes, dia] = data.split('-');
  return `${NOMES_DOS_DIAS[instante.getUTCDay()]}, ${dia}/${mes}/${ano}`;
}

/** `2099-03-12` → `12/03/2099`. */
function dataBr(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

interface Cenario {
  barbeariaId: string;
  acesso: string;
  profissionalId: string;
  nome: string;
  url: string;
  codigo: string;
  barbeariaNome: string;
}

/** Barbearia nova, administrador logado pela tela e profissional criado pela API. */
async function prepararCenario(
  page: Page,
  request: APIRequestContext,
  rotulo: string,
): Promise<Cenario> {
  await usarIpUnico(page);
  const tag = emailUnico().slice(0, 8);
  const barbearia = await criarBarbeariaCli(`${rotulo} ${tag}`);
  const admin = await administradorCli(request, barbearia.codigo, `Admin ${rotulo} ${tag}`);
  const { acesso } = await criarSessao(request, undefined, admin.email);
  await entrarPelaTela(page, admin.email);
  await expect(page).toHaveURL(/\/area$/);

  const nome = `Profissional ${tag}`;
  const criado = await request.post(`${API}/v1/profissionais`, {
    headers: { ...comAcesso(acesso), [CABECALHO]: admin.barbeariaId },
    data: { nomeExibicao: nome },
  });
  expect(criado.status()).toBe(201);
  const { id } = (await criado.json()) as { id: string };
  return {
    barbeariaId: admin.barbeariaId,
    acesso,
    profissionalId: id,
    nome,
    url: `/area/profissionais/${id}/horarios`,
    codigo: barbearia.codigo,
    barbeariaNome: barbearia.nome,
  };
}

/** Chamada de administrador à API (preparação e conferência, não a interação dos testes). */
function doAdmin(cenario: Cenario) {
  return { ...comAcesso(cenario.acesso), [CABECALHO]: cenario.barbeariaId };
}

async function configurarDiaPelaApi(
  request: APIRequestContext,
  cenario: Cenario,
  diaSemana: number,
  corpo: unknown,
): Promise<void> {
  const r = await request.patch(
    `${API}/v1/profissionais/${cenario.profissionalId}/jornada/${diaSemana}`,
    { headers: doAdmin(cenario), data: corpo as object },
  );
  expect(r.status()).toBe(200);
}

/** Formulário de um dia da semana, pelo nome acessível (`aria-labelledby`). */
function formularioDoDia(page: Page, diaSemana: number) {
  return page.getByRole('form', { name: NOMES_DOS_DIAS[diaSemana]! });
}

/** Formulário de exceção pelo nome (`aria-label`), ex.: "Nova folga". */
function formularioExcecao(page: Page, nome: string) {
  return page.getByRole('form', { name: nome, exact: true });
}

test.describe('web: horários do profissional (spec 0008, fatia 6)', () => {
  test('sem horário configurado orienta; o link na lista leva à tela de horários', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Vazio');

    await page.goto('/area/profissionais');
    await page.getByRole('link', { name: `Horários de ${cenario.nome}` }).click();
    await expect(page).toHaveURL(new RegExp(`${cenario.profissionalId}/horarios$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Horários' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sem horário configurado' })).toBeVisible();
    await expect(
      page.getByText('Adicione uma faixa de trabalho em um dos dias abaixo e salve o dia.'),
    ).toBeVisible();
    await expect(page.getByText('Sem faixas: não trabalha neste dia.').first()).toBeVisible();
    await expect(page.getByText('Horários no fuso da barbearia:')).toBeVisible();
    await expect(page.getByText('UTC', { exact: true })).toBeVisible();
  });

  test('configura faixa com fim 00:00 (vira 24:00) e intervalo; a tela mostra o salvo', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Faixa');
    await page.goto(cenario.url);

    const segunda = formularioDoDia(page, 1);
    await segunda.getByRole('button', { name: 'Adicionar faixa em segunda-feira' }).click();
    await segunda.getByLabel('Início da faixa 1').fill('09:00');
    await segunda.getByLabel('Fim da faixa 1').fill('00:00');
    await segunda.getByRole('button', { name: 'Adicionar intervalo em segunda-feira' }).click();
    await segunda.getByLabel('Início do intervalo 1').fill('12:00');
    await segunda.getByLabel('Fim do intervalo 1').fill('13:00');
    await segunda.getByRole('button', { name: 'Salvar segunda-feira' }).click();

    await expect(page.getByText('Horários de segunda-feira salvos.')).toBeVisible();
    // A API guarda 24:00; a tela mostra o campo como 00:00 (o `input type="time"` não tem 24:00).
    const jornada = await request.get(`${API}/v1/profissionais/${cenario.profissionalId}/jornada`, {
      headers: doAdmin(cenario),
    });
    const { dias } = (await jornada.json()) as {
      dias: { diaSemana: number; faixas: { fim: string }[]; intervalos: unknown[] }[];
    };
    expect(dias[1]!.faixas).toEqual([{ inicio: '09:00', fim: '24:00' }]);
    expect(dias[1]!.intervalos).toEqual([{ inicio: '12:00', fim: '13:00' }]);

    await page.reload();
    await expect(segunda.getByLabel('Fim da faixa 1')).toHaveValue('00:00');
    await expect(segunda.getByLabel('Início do intervalo 1')).toHaveValue('12:00');
    await expect(segunda.getByRole('button', { name: 'Salvar segunda-feira' })).toBeVisible();
    // Sem alteração, não há o que salvar: o botão Descartar só aparece com rascunho sujo.
    await expect(
      segunda.getByRole('button', { name: 'Descartar alterações de segunda-feira' }),
    ).toHaveCount(0);
  });

  test('erro no campo: intervalo fora da faixa e campo vazio', async ({ page, request }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Erro');
    await page.goto(cenario.url);
    const terca = formularioDoDia(page, 2);

    // Campo vazio: erro local antes de enviar.
    await terca.getByRole('button', { name: 'Adicionar faixa em terça-feira' }).click();
    await terca.getByRole('button', { name: 'Salvar terça-feira' }).click();
    await expect(terca.getByText('Preencha o início e o fim de cada horário.')).toBeVisible();

    // Intervalo fora da faixa: a API responde 400 no campo `intervalos`, mostrado no bloco de intervalos.
    await terca.getByLabel('Início da faixa 1').fill('09:00');
    await terca.getByLabel('Fim da faixa 1').fill('12:00');
    await terca.getByRole('button', { name: 'Adicionar intervalo em terça-feira' }).click();
    await terca.getByLabel('Início do intervalo 1').fill('13:00');
    await terca.getByLabel('Fim do intervalo 1').fill('14:00');
    await terca.getByRole('button', { name: 'Salvar terça-feira' }).click();
    await expect(
      terca.getByText('Todo intervalo precisa estar dentro das faixas do dia.'),
    ).toBeVisible();
    await expect(page.getByText('Horários de terça-feira salvos.')).toHaveCount(0);
  });

  test('descartar alterações volta o rascunho ao salvo', async ({ page, request }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Descarte');
    await configurarDiaPelaApi(request, cenario, 3, {
      faixas: [{ inicio: '08:00', fim: '12:00' }],
    });
    await page.goto(cenario.url);
    const quarta = formularioDoDia(page, 3);
    await quarta.getByLabel('Fim da faixa 1').fill('10:00');
    await quarta.getByRole('button', { name: 'Descartar alterações de quarta-feira' }).click();
    await expect(page.getByText('Alterações descartadas.')).toBeVisible();
    await expect(quarta.getByLabel('Fim da faixa 1')).toHaveValue('12:00');
  });

  test('semana reflete o bloqueio depois de gravar; a semana mostra o fuso da barbearia', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Semana');
    // 2099-03-12 é uma quinta-feira (dia 4). Jornada 09:00-18:00 vem da API.
    await configurarDiaPelaApi(request, cenario, 4, {
      faixas: [{ inicio: '09:00', fim: '18:00' }],
    });
    await page.goto(`${cenario.url}?semana=2099-03-09`);
    const semana = page.getByRole('list', { name: 'Disponibilidade por dia' });
    const dia = rotuloDoDia('2099-03-12');
    await expect(semana.locator('li', { hasText: dia })).toContainText('09:00 às 18:00');

    await page
      .getByRole('form', { name: 'Novo bloqueio' })
      .getByLabel('Data do bloqueio')
      .fill('2099-03-12');
    const bloqueio = page.getByRole('form', { name: 'Novo bloqueio' });
    await bloqueio.getByLabel('Hora inicial').fill('10:00');
    await bloqueio.getByLabel('Hora final').fill('11:00');
    await bloqueio.getByRole('button', { name: 'Adicionar bloqueio' }).click();
    await expect(page.getByText('Bloqueio adicionado.')).toBeVisible();

    await expect(semana.locator('li', { hasText: dia })).toContainText(
      '09:00 às 10:00, 11:00 às 18:00',
    );
    await expect(page.getByText('Horários no fuso da barbearia:')).toBeVisible();

    // Navegação: "Próxima semana" avança 7 dias e o item some desta lista de 7 dias.
    await page.getByRole('button', { name: 'Próxima semana' }).click();
    await expect(page).toHaveURL(/semana=2099-03-16/);
    await expect(semana.locator('li', { hasText: dia })).toHaveCount(0);
  });

  test('folga: duplicada dá 409 no campo; editar e remover com confirmação', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Folga');
    await page.goto(cenario.url);
    const nova = formularioExcecao(page, 'Nova folga');
    await nova.getByLabel('Data da folga').fill('2099-03-10');
    await nova.getByRole('button', { name: 'Adicionar folga' }).click();
    await expect(page.getByText('Folga adicionada.')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Folgas' }).getByText(dataBr('2099-03-10')),
    ).toBeVisible();

    // Segunda folga na mesma data: 409, erro no campo "Data da folga".
    await nova.getByLabel('Data da folga').fill('2099-03-10');
    await nova.getByRole('button', { name: 'Adicionar folga' }).click();
    await expect(nova.getByText('Já há folga nesta data.')).toBeVisible();

    // Editar a folga existente para outra data.
    await page.getByRole('button', { name: `Editar folga de ${dataBr('2099-03-10')}` }).click();
    const edicao = page.getByRole('form', { name: `Editar folga de ${dataBr('2099-03-10')}` });
    await edicao.getByLabel('Data da folga').fill('2099-03-11');
    await edicao.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Folga atualizada.')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Folgas' }).getByText(dataBr('2099-03-11')),
    ).toBeVisible();

    // Remover com confirmação.
    await page.getByRole('button', { name: `Remover folga de ${dataBr('2099-03-11')}` }).click();
    await page
      .getByRole('button', { name: `Confirmar remoção de folga de ${dataBr('2099-03-11')}` })
      .click();
    await expect(page.getByText('Folga removida.')).toBeVisible();
    await expect(page.getByText('Nenhuma folga atual ou futura.')).toBeVisible();
  });

  test('ausência: criar férias, validar motivo, editar e remover', async ({ page, request }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Ausencia');
    await page.goto(cenario.url);
    const novo = formularioExcecao(page, 'Novo período de férias ou ausência');

    // "Ausência" exige motivo; a falta dele é erro no campo, sem enviar.
    await novo.getByLabel('Tipo').selectOption('ausencia');
    await novo.getByLabel('Data inicial').fill('2099-04-01');
    await novo.getByLabel('Data final').fill('2099-04-05');
    await novo.getByRole('button', { name: 'Adicionar período' }).click();
    await expect(novo.getByText('Preencha o campo “Motivo do período”.')).toBeVisible();

    // Férias sem motivo é permitida.
    await novo.getByLabel('Tipo').selectOption('ferias');
    await novo.getByRole('button', { name: 'Adicionar período' }).click();
    await expect(page.getByText('Período adicionado.')).toBeVisible();
    await expect(
      page.getByText(`Férias: ${dataBr('2099-04-01')} a ${dataBr('2099-04-05')}`),
    ).toBeVisible();

    // Editar: estender a data final.
    const alvo = `férias de ${dataBr('2099-04-01')} a ${dataBr('2099-04-05')}`;
    await page.getByRole('button', { name: `Editar ${alvo}` }).click();
    const edicao = page.getByRole('form', { name: `Editar ${alvo}` });
    await edicao.getByLabel('Data final').fill('2099-04-08');
    await edicao.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Período atualizado.')).toBeVisible();
    await expect(
      page.getByText(`Férias: ${dataBr('2099-04-01')} a ${dataBr('2099-04-08')}`),
    ).toBeVisible();

    // Remover com confirmação.
    const atual = `férias de ${dataBr('2099-04-01')} a ${dataBr('2099-04-08')}`;
    await page.getByRole('button', { name: `Remover ${atual}` }).click();
    await page.getByRole('button', { name: `Confirmar remoção de ${atual}` }).click();
    await expect(page.getByText('Período removido.')).toBeVisible();
  });

  test('bloqueio: criar, editar fim e remover', async ({ page, request }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Bloqueio');
    await page.goto(cenario.url);
    const novo = formularioExcecao(page, 'Novo bloqueio');
    await novo.getByLabel('Data do bloqueio').fill('2099-05-06');
    await novo.getByLabel('Hora inicial').fill('09:00');
    await novo.getByLabel('Hora final').fill('10:00');
    await novo.getByRole('button', { name: 'Adicionar bloqueio' }).click();
    await expect(page.getByText('Bloqueio adicionado.')).toBeVisible();

    const alvo = `bloqueio de ${dataBr('2099-05-06')}, 09:00 às 10:00`;
    await page.getByRole('button', { name: `Editar ${alvo}` }).click();
    const edicao = page.getByRole('form', { name: `Editar ${alvo}` });
    await edicao.getByLabel('Hora final').fill('11:00');
    await edicao.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Bloqueio atualizado.')).toBeVisible();
    await expect(page.getByText(`${dataBr('2099-05-06')}, 09:00 às 11:00`)).toBeVisible();

    const atual = `bloqueio de ${dataBr('2099-05-06')}, 09:00 às 11:00`;
    await page.getByRole('button', { name: `Remover ${atual}` }).click();
    await page.getByRole('button', { name: `Confirmar remoção de ${atual}` }).click();
    await expect(page.getByText('Bloqueio removido.')).toBeVisible();
  });

  test('filtro "Período de folgas": passados mostra a folga antiga; atuais não', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Passados');
    const criada = await request.post(`${API}/v1/profissionais/${cenario.profissionalId}/folgas`, {
      headers: doAdmin(cenario),
      data: { data: '2001-01-10' },
    });
    expect(criada.status()).toBe(201);

    await page.goto(cenario.url);
    await expect(page.getByText('Nenhuma folga atual ou futura.')).toBeVisible();
    await page.getByLabel('Período de folgas').selectOption('passados');
    await expect(
      page.getByRole('list', { name: 'Folgas' }).getByText(dataBr('2001-01-10')),
    ).toBeVisible();
    await page.getByLabel('Período de folgas').selectOption('atuais');
    await expect(page.getByText('Nenhuma folga atual ou futura.')).toBeVisible();
  });

  test('cliente vê acesso restrito e nada da configuração', async ({ page, request }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Restrito');
    // Cliente comum da barbearia: cadastro pela API e vínculo pelo código de entrada.
    const email = emailUnico();
    const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: corpoCadastro(email, { nome: 'Cliente Restrito' }),
    });
    expect(cadastro.status()).toBe(201);
    const login = await entrar(request, email, undefined, ipUnico());
    const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
    const vinculo = await request.post(`${API}/v1/vinculos`, {
      headers: comAcesso(tokenAcesso),
      data: { codigo: cenario.codigo },
    });
    expect(vinculo.status()).toBe(201);

    await page.context().clearCookies();
    await usarIpUnico(page);
    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area$/);
    await page.goto(cenario.url);
    await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
    await expect(
      page.getByText(
        `Só administradores veem a configuração de horários de ${cenario.barbeariaNome}.`,
      ),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sem horário configurado' })).toHaveCount(0);
    await expect(page.getByRole('form', { name: 'Nova folga' })).toHaveCount(0);
  });

  test('id inexistente mostra "Profissional não encontrado" com volta à lista', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Inexistente');
    await page.goto(`/area/profissionais/${UUID_INEXISTENTE}/horarios`);
    await expect(page.getByRole('heading', { name: 'Profissional não encontrado' })).toBeVisible();
    await page.getByRole('link', { name: 'Voltar para Profissionais' }).click();
    await expect(page).toHaveURL(/\/area\/profissionais$/);
    expect(cenario.barbeariaId).toBeTruthy();
  });

  test('falha ao carregar a jornada mostra "Tentar novamente", que recarrega', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Retentar');
    await configurarDiaPelaApi(request, cenario, 5, {
      faixas: [{ inicio: '10:00', fim: '11:00' }],
    });

    // A primeira leitura da jornada falha; a segunda passa pela rota normal (fallback).
    let falhar = true;
    await page.route(`${API}/v1/profissionais/${cenario.profissionalId}/jornada`, async (rota) => {
      if (falhar) {
        falhar = false;
        await rota.abort();
      } else {
        await rota.fallback();
      }
    });
    await page.goto(cenario.url);
    await expect(
      page.getByRole('heading', { name: 'Não foi possível carregar a jornada' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(
      page.getByRole('heading', { name: 'Não foi possível carregar a jornada' }),
    ).toHaveCount(0);
    await expect(formularioDoDia(page, 5).getByLabel('Início da faixa 1')).toHaveValue('10:00');
  });
});

test.describe('web: horários com o navegador em outro fuso', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('datas e a semana aparecem no dia certo mesmo com o navegador em Nova York', async ({
    page,
    request,
  }) => {
    const cenario = await prepararCenario(page, request, 'Horarios Fuso');
    // Domingo 2099-03-08 (dia 0) com faixa às 00:00-01:00 UTC: o navegador em Nova York veria o dia anterior se
    // a data passasse pelo fuso do navegador. A tela deve mostrar domingo, 08/03/2099.
    await configurarDiaPelaApi(request, cenario, 0, {
      faixas: [{ inicio: '00:00', fim: '01:00' }],
    });
    await page.goto(`${cenario.url}?semana=2099-03-08`);
    const semana = page.getByRole('list', { name: 'Disponibilidade por dia' });
    await expect(semana.locator('li', { hasText: rotuloDoDia('2099-03-08') })).toContainText(
      '00:00 às 01:00',
    );

    await page
      .getByRole('form', { name: 'Nova folga' })
      .getByLabel('Data da folga')
      .fill('2099-03-08');
    await page.getByRole('button', { name: 'Adicionar folga' }).click();
    await expect(page.getByRole('list', { name: 'Folgas' }).getByText('08/03/2099')).toBeVisible();
  });
});
