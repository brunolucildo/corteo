import { expect, test } from '@playwright/test';
import { API, corpoCadastro, emailUnico, ipUnico } from '../api/auxiliar-autenticacao';
import {
  agendar,
  br,
  coluna,
  criarCenarioDaAgenda,
  dia,
  dialogo,
  entrarNaAgenda,
  irPelaAgenda,
} from './auxiliar-agenda';
import { entrarPelaTela, usarIpUnico } from './auxiliar-web';

// Agenda do administrador na web (spec 0014). Dados FICTÍCIOS; uma barbearia por teste.
const DIA = dia(2);

test.describe('web: agenda do administrador (spec 0014)', () => {
  // O navegador em outro fuso prova que as horas são as da barbearia.
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('o dia mostra agendamento, bloqueio e livre no fuso da barbearia; dia vazio orienta', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Dia');
    await agendar(request, c, DIA, '10:00');
    const bloqueio = await request.post(`${API}/v1/profissionais/${c.ana.id}/bloqueios`, {
      headers: c.cabecalhos,
      data: { data: DIA, inicio: '14:00', fim: '15:00' },
    });
    expect(bloqueio.status()).toBe(201);
    await entrarNaAgenda(page, c, `data=${DIA}`);

    const ana = coluna(page, c.ana.nome);
    await expect(
      ana.getByRole('button', {
        name: new RegExp(`10:00–10:30 ${c.cliente.nome} ${c.nomes.corte} · Agendado`),
      }),
    ).toBeVisible();
    await expect(ana.getByText('Bloqueio 14:00–15:00')).toBeVisible();
    await expect(ana.getByText('Livre 09:00–10:00')).toBeVisible();
    await expect(ana.getByText('Livre 15:00–18:00')).toBeVisible();
    await expect(coluna(page, c.bia.nome).getByText('Livre 09:00–18:00')).toBeVisible();

    await page.getByRole('button', { name: 'Próximo dia' }).click();
    await expect(page).toHaveURL(new RegExp(`data=${dia(3)}`));
    await expect(page.getByText('Nenhum agendamento neste dia.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Novo agendamento', exact: true })).toHaveCount(
      2,
    );
  });

  test('barbeiro não vê a agenda', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Barbeiro');
    const email = emailUnico();
    const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: corpoCadastro(email, { nome: 'Barbeiro Ficticio' }),
    });
    expect(cadastro.status()).toBe(201);
    const associado = await request.post(`${API}/v1/profissionais/${c.ana.id}/conta`, {
      headers: c.cabecalhos,
      data: { email },
    });
    expect(associado.status()).toBe(200);

    await usarIpUnico(page);
    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area$/);
    await page.goto('/area/agenda');
    await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Agenda', exact: true })).toHaveCount(0);
  });

  test('cria com "qualquer" e mostra quem atende; horário tomado recarrega a lista', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Criar');
    await entrarNaAgenda(page, c, `data=${DIA}`);

    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    const janela = dialogo(page);
    await janela.getByRole('searchbox', { name: 'Cliente' }).fill(c.cliente.nome);
    await janela.getByRole('button', { name: 'Buscar cliente' }).click();
    await janela.getByRole('button', { name: c.cliente.nome }).click();
    expect(page.url()).not.toContain('Cliente');
    await janela.getByLabel(c.nomes.barba).check();
    await janela.getByLabel('11:00').check();
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();

    await expect(dialogo(page)).toBeHidden();
    await expect(
      page.getByText(`Agendamento criado: ${br(DIA)} às 11:00 com ${c.ana.nome}.`),
    ).toBeVisible();
    await expect(
      coluna(page, c.ana.nome).getByRole('button', { name: /11:00–11:30/ }),
    ).toBeVisible();

    // Outra sessão ocupa o horário entre a escolha e a confirmação.
    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    await janela.getByRole('searchbox', { name: 'Cliente' }).fill(c.cliente.nome);
    await janela.getByRole('searchbox', { name: 'Cliente' }).press('Enter');
    await janela.getByRole('button', { name: c.cliente.nome }).click();
    await janela.getByLabel(c.nomes.corte).check();
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await janela.getByLabel('Observações (opcional)').fill('preferência de teste');
    await janela.getByLabel('14:00').check();
    await agendar(request, c, DIA, '14:00');
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();

    await expect(janela.getByText('Horário indisponível. Escolha outro horário.')).toBeVisible();
    await expect(janela.getByLabel('14:30')).toBeVisible();
    await expect(janela.getByLabel('14:00')).toHaveCount(0);
    await expect(janela.getByLabel('Observações (opcional)')).toHaveValue('preferência de teste');
    await janela.getByLabel('15:00').check();
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();
    await expect(dialogo(page)).toBeHidden();
  });

  test('resposta perdida: enviar de novo repete a mesma chave e não duplica', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Chave');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const chaves: string[] = [];
    await page.route(`${API}/v1/agendamentos`, async (rota) => {
      if (rota.request().method() !== 'POST') return rota.fallback();
      chaves.push(rota.request().headers()['idempotency-key'] ?? '');
      if (chaves.length > 1) return rota.fallback();
      // O servidor grava, mas a resposta não chega à tela.
      const resposta = await rota.fetch();
      expect(resposta.status()).toBe(201);
      await rota.abort();
    });

    await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
    const janela = dialogo(page);
    await janela.getByRole('searchbox', { name: 'Cliente' }).press('Enter');
    await janela.getByRole('button', { name: c.cliente.nome }).click();
    await janela.getByLabel(c.nomes.corte).check();
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await janela.getByLabel('16:00').check();
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();
    await expect(janela.getByText(/Não foi possível falar com o servidor/)).toBeVisible();
    await janela.getByRole('button', { name: 'Criar agendamento' }).click();

    await expect(janela).toBeHidden();
    expect(chaves).toHaveLength(2);
    expect(chaves[1]).toBe(chaves[0]);
    await expect(coluna(page, c.ana.nome).locator('.bloco')).toHaveCount(1);
  });

  test('cancela com e sem motivo; o horário volta a ficar livre', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Cancelar');
    await agendar(request, c, DIA, '10:00');
    await agendar(request, c, DIA, '11:00');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const ana = coluna(page, c.ana.nome);
    const janela = dialogo(page);

    await ana.getByRole('button', { name: /^10:00–10:30/ }).click();
    await janela.getByRole('button', { name: 'Cancelar agendamento' }).click();
    await janela.getByLabel('Motivo (opcional)').fill('Motivo ficticio');
    await janela.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(janela.getByText('Motivo do cancelamento')).toBeVisible();
    await expect(janela.getByText('Motivo ficticio')).toBeVisible();
    await janela.getByRole('button', { name: 'Fechar' }).click();
    await expect(page.getByText('Agendamento cancelado.')).toBeVisible();
    await expect(ana.getByText('Livre 09:00–11:00')).toBeVisible();

    await ana.getByRole('button', { name: /^11:00–11:30/ }).click();
    await janela.getByRole('button', { name: 'Cancelar agendamento' }).click();
    await janela.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(janela.getByText('Não informado')).toBeVisible();
    await janela.getByRole('button', { name: 'Fechar' }).click();

    await page.getByLabel('Status').selectOption('cancelado');
    await expect(ana.getByRole('button', { name: /Cancelado/ })).toHaveCount(2);
  });

  test('edita observações e horário, troca de profissional e recusa a troca com conflito', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Editar');
    await agendar(request, c, DIA, '10:00');
    // O preço do catálogo muda depois: o item mantido conserva o original.
    const preco = await request.patch(`${API}/v1/servicos/${c.corte}`, {
      headers: c.cabecalhos,
      data: { precoCentavos: 9900 },
    });
    expect(preco.status()).toBe(200);
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const janela = dialogo(page);
    const abrirDa = (nome: string, hora: string) =>
      coluna(page, nome)
        .getByRole('button', { name: new RegExp(`^${hora}–`) })
        .click();

    await abrirDa(c.ana.nome, '10:00');
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Observações (opcional)').fill('nota ficticia');
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByText('nota ficticia')).toBeVisible();
    await expect(janela.getByText(/R\$\s45,00/)).toBeVisible();

    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    // Novo horário sobreposto ao próprio horário atual (grade de 15 min).
    await janela.getByLabel('10:15').check();
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByText(`${br(DIA)} às 10:15 até 10:45`)).toBeVisible();

    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Profissional').selectOption(c.bia.id);
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByRole('button', { name: 'Editar', exact: true })).toBeVisible();
    await janela.getByRole('button', { name: 'Fechar' }).click();
    await expect(
      coluna(page, c.bia.nome).getByRole('button', { name: /^10:15–10:45/ }),
    ).toBeVisible();

    // Troca de volta, com o horário tomado depois de o formulário abrir.
    await abrirDa(c.bia.nome, '10:15');
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await agendar(request, c, DIA, '10:00');
    await janela.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(janela.getByText('Horário indisponível. Escolha outro horário.')).toBeVisible();
    await expect(janela.getByLabel('Profissional')).toHaveValue(c.ana.id);
  });

  test('teclado: abre o bloco, avisa antes de descartar e devolve o foco', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Teclado');
    await agendar(request, c, DIA, '10:00');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const bloco = coluna(page, c.ana.nome).getByRole('button', { name: /^10:00–10:30/ });
    const janela = dialogo(page);

    await bloco.focus();
    await page.keyboard.press('Enter');
    await expect(janela).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(janela).toBeHidden();
    await expect(bloco).toBeFocused();

    await page.keyboard.press('Enter');
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Observações (opcional)').fill('rascunho');
    let perguntas = 0;
    page.on('dialog', (pergunta) => {
      perguntas += 1;
      void (perguntas === 1 ? pergunta.dismiss() : pergunta.accept());
    });
    await page.keyboard.press('Escape');
    await expect(janela.getByLabel('Observações (opcional)')).toHaveValue('rascunho');
    await page.keyboard.press('Escape');
    await expect(janela).toBeHidden();
    await expect(bloco).toBeFocused();
    expect(perguntas).toBe(2);
  });

  test('semana, mês e filtros', async ({ page, request }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Semana');
    await agendar(request, c, DIA, '10:00');
    await agendar(request, c, DIA, '11:00', { servicoIds: [c.barba] });
    await agendar(request, c, dia(9), '15:00');
    await entrarNaAgenda(page, c, `visao=semana&data=${DIA}`);
    const blocos = page.locator('.bloco');

    await expect(blocos).toHaveCount(2);
    await page.getByRole('button', { name: 'Próxima semana' }).click();
    await expect(blocos).toHaveCount(1);
    await expect(blocos.first()).toContainText('15:00');
    await page.getByRole('button', { name: 'Semana anterior' }).click();
    await expect(page).toHaveURL(new RegExp(`data=${DIA}`));
    await expect(blocos).toHaveCount(2);

    await page.getByLabel('Profissional').selectOption(c.ana.id);
    await page.getByLabel('Status').selectOption('agendado');
    await page.getByLabel('Serviço').selectOption(c.barba);
    await expect(blocos).toHaveCount(1);
    await expect(blocos.first()).toContainText('11:00');
    // Fora do filtro continua ocupado, sem dados.
    await expect(page.getByText('Ocupado 10:00–10:30')).toBeVisible();

    await page.getByLabel('Serviço').selectOption('');
    await page.getByRole('button', { name: 'Mês', exact: true }).click();
    const doDia = page.getByRole('button', { name: new RegExp(`${br(DIA)}: 2 agendamentos`) });
    await expect(doDia).toBeVisible();
    await doDia.click();
    await expect(page).toHaveURL(new RegExp(`data=${DIA}`));
    await expect(page.getByRole('button', { name: 'Dia', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(blocos).toHaveCount(2);
  });

  test('bloquear pela agenda avisa os afetados sem cancelar; horários também avisa', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Bloqueio');
    await agendar(request, c, DIA, '10:00');
    await entrarNaAgenda(page, c, `data=${DIA}`);

    await page.getByRole('button', { name: 'Bloquear período' }).click();
    const janela = dialogo(page);
    await janela.getByLabel('Profissional').selectOption(c.ana.id);
    await janela.getByLabel('Hora inicial').fill('09:30');
    await janela.getByLabel('Hora final').fill('11:00');
    await janela.getByRole('button', { name: 'Adicionar bloqueio' }).click();

    await expect(dialogo(page)).toBeHidden();
    await expect(page.getByText('Há 1 agendamento neste período.')).toBeVisible();
    await expect(page.getByRole('link', { name: `${br(DIA)} às 10:00` })).toBeVisible();
    const ana = coluna(page, c.ana.nome);
    await expect(ana.getByText('Bloqueio 09:30–11:00')).toBeVisible();
    await expect(ana.getByRole('button', { name: /^10:00–10:30.*Agendado/ })).toBeVisible();

    await page.goto(`/area/profissionais/${c.ana.id}/horarios`);
    const folga = page.getByRole('form', { name: 'Nova folga', exact: true });
    await folga.getByLabel('Data da folga').fill(DIA);
    await folga.getByRole('button', { name: 'Adicionar folga' }).click();
    await expect(page.getByText('Há 1 agendamento neste período.')).toBeVisible();
    await page.getByRole('link', { name: `${br(DIA)} às 10:00` }).click();
    await expect(dialogo(page)).toBeVisible();
    await expect(dialogo(page).getByText(c.cliente.nome)).toBeVisible();
  });

  test('histórico paginado no cliente e no profissional, do mais recente', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Historico');
    for (let indice = 0; indice < 11; indice++) await agendar(request, c, dia(2 + indice), '10:00');
    await entrarNaAgenda(page, c);

    await page.goto(`/area/clientes/${c.cliente.id}`);
    const lista = page.getByRole('list', { name: 'Histórico de agendamentos' });
    await expect(lista.getByRole('listitem')).toHaveCount(10);
    await expect(lista.getByRole('listitem').first()).toContainText(`${br(dia(12))} às 10:00`);
    await page.getByRole('link', { name: 'Próxima página' }).click();
    await expect(lista.getByRole('listitem')).toHaveCount(1);
    await expect(lista.getByRole('listitem')).toContainText(br(dia(2)));

    await page.goto(`/area/profissionais/${c.ana.id}`);
    await expect(lista.getByRole('listitem')).toHaveCount(10);
    await lista.getByRole('link', { name: `${br(dia(12))} às 10:00` }).click();
    await expect(dialogo(page)).toBeVisible();
    await dialogo(page).getByRole('button', { name: 'Fechar' }).click();
    await irPelaAgenda(page);
  });
});
