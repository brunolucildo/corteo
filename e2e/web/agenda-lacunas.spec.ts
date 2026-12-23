import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { API } from '../api/auxiliar-autenticacao';
import { criarBarbeariaCli } from './auxiliar-barbearias';
import {
  agendar,
  br,
  coluna,
  criarCenarioDaAgenda,
  dia,
  dialogo,
  entrarNaAgenda,
  FUSO,
  irPelaAgenda,
} from './auxiliar-agenda';
import { entrarPelaTela, usarIpUnico } from './auxiliar-web';

// Lacunas da agenda web (spec 0014): foco, descarte, 422, duplo clique, férias/ausência,
// semana vazia e troca de barbearia. Dados FICTÍCIOS; datas relativas a hoje.
const DIA = dia(2);
const executar = promisify(execFile);
// Texto, não função: o tsconfig do E2E não tem a lib DOM (como em escolha-barbearia.spec.ts).
const DENTRO_DO_DIALOGO = "document.activeElement?.closest('dialog') !== null";

/** Liga uma conta já existente como administradora de outra barbearia (CLI do papel administrativo). */
async function vincularAdministrador(email: string, codigo: string): Promise<void> {
  const caminho = fileURLToPath(
    new URL('../../apps/api/dist/cli/criar-administrador.js', import.meta.url),
  );
  await executar(process.execPath, [caminho, '--email', email, '--codigo', codigo], {
    env: process.env,
    encoding: 'utf8',
  });
}

test.describe('web: agenda, lacunas de interface (spec 0014)', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('foco fica dentro do diálogo, Tab não escapa e Esc devolve o foco ao botão de origem', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Foco');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const origem = page.getByRole('button', { name: 'Novo agendamento', exact: true }).first();
    await origem.click();
    const janela = dialogo(page);
    await expect(janela).toBeVisible();

    const dentro = () => page.evaluate(DENTRO_DO_DIALOGO);
    expect(await dentro()).toBe(true);
    // Até o último controle (sem passar dele), o foco fica no diálogo.
    for (let passo = 0; passo < 10; passo++) {
      await page.keyboard.press('Tab');
      expect(await dentro(), `Tab ${passo + 1} saiu do diálogo`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(janela).toBeHidden();
    await expect(origem).toBeFocused();
  });

  test('Tab e Shift+Tab dão a volta dentro do diálogo, sem escapar para a página', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Foco Volta');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    const janela = dialogo(page);
    await expect(janela).toBeVisible();
    for (const tecla of ['Tab', 'Shift+Tab']) {
      for (let passo = 0; passo < 16; passo++) {
        await page.keyboard.press(tecla);
        const dentro = await page.evaluate(DENTRO_DO_DIALOGO);
        expect(dentro, `${tecla} ${passo + 1} saiu do diálogo`).toBe(true);
      }
    }
    // Do primeiro controle, para trás, cai no último.
    await janela.getByRole('button', { name: 'Fechar' }).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(janela.getByRole('button', { name: 'Voltar' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(janela.getByRole('button', { name: 'Fechar' })).toBeFocused();
  });

  test('origem que some depois de criar: o foco vai para o título da página', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Foco Titulo');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    // O botão do estado vazio abre o formulário e deixa de existir com o agendamento criado.
    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).last().click();
    const janela = dialogo(page);
    await janela.getByRole('searchbox', { name: 'Cliente' }).press('Enter');
    await janela.getByRole('button', { name: c.cliente.nome }).click();
    await janela.getByLabel(c.nomes.corte).check();
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await janela.getByLabel('11:00').check();
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();
    await expect(janela).toBeHidden();
    await expect(coluna(page, c.ana.nome).locator('.bloco')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeFocused();
  });

  test('editar e cancelar no detalhe levam o foco junto', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Foco Detalhe');
    await agendar(request, c, DIA, '10:00');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await coluna(page, c.ana.nome)
      .getByRole('button', { name: /^10:00–10:30/ })
      .click();
    const janela = dialogo(page);
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(janela.getByRole('checkbox').first()).toBeFocused();
    await janela.getByRole('button', { name: 'Voltar' }).click();
    await expect(janela.getByRole('button', { name: 'Editar', exact: true })).toBeFocused();
    await janela.getByRole('button', { name: 'Cancelar agendamento' }).click();
    await expect(janela.getByLabel('Motivo (opcional)')).toBeFocused();
    await janela.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(janela.getByRole('button', { name: 'Fechar' })).toBeFocused();
  });

  test('edição com hora nova e profissional novo grava os dois; data nova exige a hora', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Hora E Prof');
    const id = await agendar(request, c, DIA, '10:00');
    await entrarNaAgenda(page, c, `data=${DIA}&agendamento=${id}`);
    const janela = dialogo(page);
    const salvo = async () => {
      const r = await request.get(`${API}/v1/agendamentos/${id}`, { headers: c.cabecalhos });
      const { inicio, profissional } = (await r.json()) as {
        inicio: string;
        profissional: { id: string };
      };
      return { inicio: Date.parse(inicio), profissionalId: profissional.id };
    };

    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('14:00', { exact: true }).check();
    await janela.getByLabel('Profissional').selectOption(c.bia.id);
    await expect(janela.getByLabel('14:00', { exact: true })).toBeChecked();
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
    expect(await salvo()).toEqual({
      inicio: Date.parse(`${DIA}T14:00:00-03:00`),
      profissionalId: c.bia.id,
    });

    // Só a data muda: não vale como "manter", e fechar pede confirmação.
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Data').fill(dia(3));
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByText('Escolha um horário.')).toBeVisible();
    let perguntas = 0;
    page.on('dialog', (pergunta) => {
      perguntas += 1;
      void pergunta.dismiss();
    });
    await janela.getByRole('button', { name: 'Fechar' }).click();
    expect(perguntas).toBe(1);
    await janela.getByLabel('15:00', { exact: true }).check();
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
    expect((await salvo()).inicio).toBe(Date.parse(`${dia(3)}T15:00:00-03:00`));
  });

  test('filtro em profissional inativo não recebe o bloqueio', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Bloqueio Inativo');
    const r = await request.patch(`${API}/v1/profissionais/${c.bia.id}`, {
      headers: c.cabecalhos,
      data: { ativo: false },
    });
    expect(r.status()).toBe(200);
    await entrarNaAgenda(page, c, `data=${DIA}&profissionalId=${c.bia.id}`);
    await page.getByRole('button', { name: 'Bloquear período' }).click();
    const janela = dialogo(page);
    await expect(janela.getByLabel('Profissional')).toHaveValue(c.ana.id);
    await janela.getByLabel('Hora inicial').fill('09:00');
    await janela.getByLabel('Hora final').fill('10:00');
    const pedido = page.waitForRequest(
      (p) => p.method() === 'POST' && p.url().includes('/bloqueios'),
    );
    await janela.getByRole('button', { name: 'Adicionar bloqueio' }).click();
    expect((await pedido).url()).toContain(`/profissionais/${c.ana.id}/`);
  });

  test('erro na primeira carga não vem com o aviso de desatualizado', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Erro Inicial');
    await page.route(new RegExp('/v1/agendamentos/agenda'), (rota) =>
      rota.request().method() === 'GET' ? rota.abort() : rota.fallback(),
    );
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const erro = page.getByRole('heading', { name: 'Não foi possível carregar a agenda' });
    await expect(erro).toBeVisible();
    const nova = page.waitForEvent('requestfailed', (p) => p.url().includes('/agenda?'));
    await page.getByRole('button', { name: 'Atualizar' }).click();
    await nova;
    await expect(erro).toBeVisible();
    await expect(page.getByText(/pode estar desatualizado/)).toBeHidden();
  });

  test('dois passos seguidos na barra valem os dois', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Corrida');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await expect(coluna(page, c.ana.nome)).toBeVisible();
    // Os dois cliques antes de a URL mudar.
    await page.evaluate(`(() => {
      const botao = [...document.querySelectorAll('button')].find(
        (b) => b.textContent === 'Próximo dia',
      );
      botao.click();
      botao.click();
    })()`);
    await expect(page).toHaveURL(new RegExp(`data=${dia(4)}`));
  });

  test('"Fechar" com alterações pede confirmação: cancelar mantém, confirmar descarta', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Descarte');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    const janela = dialogo(page);
    await janela.getByLabel('Observações (opcional)').fill('rascunho ficticio');

    let perguntas = 0;
    page.on('dialog', (pergunta) => {
      perguntas += 1;
      void (perguntas === 1 ? pergunta.dismiss() : pergunta.accept());
    });
    await janela.getByRole('button', { name: 'Fechar' }).click();
    await expect(janela).toBeVisible();
    await expect(janela.getByLabel('Observações (opcional)')).toHaveValue('rascunho ficticio');
    await janela.getByRole('button', { name: 'Fechar' }).click();
    await expect(janela).toBeHidden();
    expect(perguntas).toBe(2);
  });

  test('422 ao criar mantém o formulário e o que foi preenchido; a mensagem vai ao campo', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Validacao');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await page.route(`${API}/v1/agendamentos`, async (rota) => {
      if (rota.request().method() !== 'POST') return rota.fallback();
      await rota.fulfill({
        status: 422,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          status: 422,
          erros: [{ campo: 'observacoes', mensagem: 'Observações muito longas (teste).' }],
        }),
      });
    });

    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    const janela = dialogo(page);
    await janela.getByRole('searchbox', { name: 'Cliente' }).press('Enter');
    await janela.getByRole('button', { name: c.cliente.nome }).click();
    await janela.getByLabel(c.nomes.corte).check();
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await janela.getByLabel('Observações (opcional)').fill('nota que deve ficar');
    await janela.getByLabel('11:00').check();
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();

    await expect(janela.getByText('Observações muito longas (teste).')).toBeVisible();
    await expect(janela).toBeVisible();
    await expect(janela.getByLabel('Observações (opcional)')).toHaveValue('nota que deve ficar');
    await expect(janela.getByLabel(c.nomes.corte)).toBeChecked();
    await expect(janela.getByLabel('Profissional')).toHaveValue(c.ana.id);
  });

  test('422 ao editar mostra a mensagem geral e mantém a edição aberta', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Validacao Edicao');
    await agendar(request, c, DIA, '10:00');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await page.route(`${API}/v1/agendamentos/*`, async (rota) => {
      if (rota.request().method() !== 'PATCH') return rota.fallback();
      await rota.fulfill({
        status: 422,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          status: 422,
          erros: [{ campo: 'status', mensagem: 'Regra de teste: atendimento já iniciado.' }],
        }),
      });
    });

    await coluna(page, c.ana.nome)
      .getByRole('button', { name: /^10:00–10:30/ })
      .click();
    const janela = dialogo(page);
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Observações (opcional)').fill('edicao que deve ficar');
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();

    await expect(janela.getByText('Regra de teste: atendimento já iniciado.')).toBeVisible();
    await expect(janela.getByRole('button', { name: 'Salvar alterações' })).toBeVisible();
    await expect(janela.getByLabel('Observações (opcional)')).toHaveValue('edicao que deve ficar');
  });

  test('duplo clique em "Criar agendamento" cria um só', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Duplo Clique');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const posts: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url() === `${API}/v1/agendamentos`) {
        posts.push(r.headers()['idempotency-key'] ?? '');
      }
    });

    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    const janela = dialogo(page);
    await janela.getByRole('searchbox', { name: 'Cliente' }).press('Enter');
    await janela.getByRole('button', { name: c.cliente.nome }).click();
    await janela.getByLabel(c.nomes.corte).check();
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await janela.getByLabel('12:00').check();
    await janela.getByRole('button', { name: 'Criar agendamento' }).dblclick();

    await expect(janela).toBeHidden();
    await expect(coluna(page, c.ana.nome).locator('.bloco')).toHaveCount(1);
    // Os dois envios, se saírem, levam a mesma chave: o servidor não cria o segundo.
    expect(new Set(posts).size).toBeLessThanOrEqual(1);
    await expect(page.getByText(/Agendamento criado/)).toBeVisible();
  });

  test('férias sobre agendamento avisa os afetados e não cancela', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Ferias');
    await agendar(request, c, DIA, '10:00');
    await usarIpUnico(page);
    await entrarPelaTela(page, c.email);
    // Espera o login terminar: um goto antes disso aborta a entrada (falha intermitente).
    await expect(page).toHaveURL(/\/area$/);
    await page.goto(`/area/profissionais/${c.ana.id}/horarios`);

    const novo = page.getByRole('form', { name: 'Novo período de férias ou ausência' });
    await novo.getByLabel('Tipo').selectOption('ferias');
    await novo.getByLabel('Data inicial').fill(DIA);
    await novo.getByLabel('Data final').fill(DIA);
    await novo.getByRole('button', { name: 'Adicionar período' }).click();

    await expect(page.getByText('Há 1 agendamento neste período.')).toBeVisible();
    await expect(page.getByRole('link', { name: `${br(DIA)} às 10:00` })).toBeVisible();
    await irPelaAgenda(page, `data=${DIA}`);
    await expect(
      coluna(page, c.ana.nome).getByRole('button', { name: /^10:00–10:30.*Agendado/ }),
    ).toBeVisible();
  });

  test('ausência sobre agendamento avisa os afetados (com motivo obrigatório)', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Ausencia');
    await agendar(request, c, DIA, '11:00');
    await usarIpUnico(page);
    await entrarPelaTela(page, c.email);
    // Espera o login terminar: um goto antes disso aborta a entrada (falha intermitente).
    await expect(page).toHaveURL(/\/area$/);
    await page.goto(`/area/profissionais/${c.ana.id}/horarios`);

    const novo = page.getByRole('form', { name: 'Novo período de férias ou ausência' });
    await novo.getByLabel('Tipo').selectOption('ausencia');
    await novo.getByLabel('Data inicial').fill(DIA);
    await novo.getByLabel('Data final').fill(DIA);
    await novo.getByRole('button', { name: 'Adicionar período' }).click();
    await expect(novo.getByText('Preencha o campo “Motivo do período”.')).toBeVisible();
    await novo.getByLabel('Motivo do período').fill('Motivo ficticio');
    await novo.getByRole('button', { name: 'Adicionar período' }).click();

    await expect(page.getByText('Há 1 agendamento neste período.')).toBeVisible();
    await expect(page.getByRole('link', { name: `${br(DIA)} às 11:00` })).toBeVisible();
  });

  test('semana sem agendamentos mostra o estado vazio com ação de criar', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Semana Vazia');
    await entrarNaAgenda(page, c, `visao=semana&data=${dia(60)}`);
    await expect(page.getByText('Nenhum agendamento nesta semana.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Novo agendamento', exact: true })).toHaveCount(
      2,
    );
  });

  test('trocar de barbearia não mostra dados da anterior', async ({ page, request }) => {
    const a = await criarCenarioDaAgenda(request, 'Agenda Troca A');
    await agendar(request, a, DIA, '10:00');
    const b = await criarBarbeariaCli('Agenda Troca B', FUSO);
    await vincularAdministrador(a.email, b.codigo);

    await usarIpUnico(page);
    await entrarPelaTela(page, a.email);
    await expect(page).toHaveURL(/\/area\/barbearias$/);
    const botoes = page.getByRole('button', { name: /^Escolher barbearia / });
    const nomes = await botoes.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') ?? ''),
    );
    const nomeB = `Escolher barbearia ${b.nome}`;
    expect(nomes).toContain(nomeB);
    const nomeA = nomes.find((n) => n !== nomeB)!;

    // Primeiro a barbearia com o agendamento.
    await page.getByRole('button', { name: nomeA, exact: true }).click();
    await irPelaAgenda(page, `data=${DIA}`);
    await expect(coluna(page, a.ana.nome).locator('.bloco')).toHaveCount(1);

    // Depois a outra: nada da primeira pode aparecer.
    await page.getByRole('link', { name: 'Barbearias', exact: true }).click();
    await page.getByRole('button', { name: nomeB, exact: true }).click();
    await irPelaAgenda(page, `data=${DIA}`);
    await expect(page.getByText(`Agenda de ${b.nome}`)).toBeVisible();
    await expect(page.getByText('Nenhum agendamento neste dia.')).toBeVisible();
    await expect(page.locator('.bloco')).toHaveCount(0);
    await expect(page.getByText(a.ana.nome)).toHaveCount(0);
    await expect(page.getByText(a.cliente.nome)).toHaveCount(0);
  });
});
