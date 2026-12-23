import { expect, test } from '@playwright/test';
import { ORIGEM_WEB } from '../portas';
import { API } from '../api/auxiliar-autenticacao';
import {
  agendar,
  coluna,
  criarCenarioDaAgenda,
  dia,
  dialogo,
  entrarNaAgenda,
} from './auxiliar-agenda';

// Agenda ao vivo (spec 0014, R11). Dados FICTÍCIOS.
const DIA = dia(2);

test.describe('web: agenda ao vivo (spec 0014)', () => {
  test('outra sessão cria e altera: a agenda atualiza sozinha e o formulário é preservado', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Viva');
    const meu = await agendar(request, c, DIA, '10:00');
    await entrarNaAgenda(page, c, `data=${DIA}`);
    await expect(page.locator('[data-ao-vivo]')).toHaveAttribute('data-ao-vivo', 'ao_vivo');
    const ana = coluna(page, c.ana.nome);
    await expect(ana.locator('.bloco')).toHaveCount(1);

    await agendar(request, c, DIA, '14:00');
    await expect(ana.locator('.bloco')).toHaveCount(2);

    await ana.getByRole('button', { name: /^10:00–10:30/ }).click();
    const janela = dialogo(page);
    await janela.getByRole('button', { name: 'Editar', exact: true }).click();
    await janela.getByLabel('Observações (opcional)').fill('meu rascunho');
    const editado = await request.patch(`${API}/v1/agendamentos/${meu}`, {
      headers: c.cabecalhos,
      data: { inicio: `${DIA}T11:00:00-03:00` },
    });
    expect(editado.status()).toBe(200);
    await expect(janela.getByText(/Este agendamento mudou/)).toBeVisible();
    await expect(janela.getByLabel('Observações (opcional)')).toHaveValue('meu rascunho');
    await expect(
      ana.getByRole('button', { name: /^11:00–11:30/, includeHidden: true }),
    ).toHaveCount(1);
  });

  test('sem ao vivo avisa; falha ao atualizar mantém a grade; ao reconectar reconsulta', async ({
    page,
    request,
  }) => {
    const c = await criarCenarioDaAgenda(request, 'Agenda Queda');
    await agendar(request, c, DIA, '10:00');
    await page.route(`${API}/v1/eventos`, (rota) =>
      rota.request().method() === 'GET' ? rota.abort() : rota.fallback(),
    );
    await entrarNaAgenda(page, c, `data=${DIA}`);
    const ana = coluna(page, c.ana.nome);
    await expect(ana.locator('.bloco')).toHaveCount(1);
    await expect(page.getByText('Atualização ao vivo indisponível')).toBeVisible();

    const agenda = new RegExp('/v1/agendamentos/agenda');
    await page.route(agenda, (rota) =>
      rota.request().method() === 'GET'
        ? rota.fulfill({
            status: 500,
            headers: {
              'Access-Control-Allow-Origin': ORIGEM_WEB,
              'Access-Control-Allow-Credentials': 'true',
            },
          })
        : rota.fallback(),
    );
    await page.getByRole('button', { name: 'Atualizar' }).click();
    await expect(page.getByText(/pode estar desatualizado/)).toBeVisible();
    await expect(ana.locator('.bloco')).toHaveCount(1);

    await page.unroute(agenda);
    await agendar(request, c, DIA, '14:00');
    await page.unroute(`${API}/v1/eventos`);
    await expect(page.locator('[data-ao-vivo]')).toHaveAttribute('data-ao-vivo', 'ao_vivo', {
      timeout: 40_000,
    });
    await expect(ana.locator('.bloco')).toHaveCount(2);
    await expect(page.getByText(/pode estar desatualizado/)).toBeHidden();
  });
});
