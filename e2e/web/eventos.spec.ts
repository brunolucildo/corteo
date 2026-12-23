import { expect, test } from '@playwright/test';
import { administradorCli, criarBarbeariaCli } from './auxiliar-barbearias';
import { API, entrarPelaTela, ipUnico, usarIpUnico } from './auxiliar-web';
import { ORIGEM_WEB } from '../portas';

// Indicador de atualização ao vivo em /area (spec 0013). Dados FICTÍCIOS e nomes únicos.
test.describe('web: atualização ao vivo', () => {
  test('fica ao vivo, avisa quando cai e volta sozinha, sem roubar o foco', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page, ipUnico());
    const { codigo } = await criarBarbeariaCli('Barbearia Ao Vivo');
    const { email } = await administradorCli(request, codigo, 'Pessoa Ao Vivo');
    const indicador = page.locator('[data-ao-vivo]');

    await entrarPelaTela(page, email);
    await expect(page.getByRole('heading', { name: 'Sua barbearia' })).toBeVisible();
    await expect(indicador).toHaveAttribute('data-ao-vivo', 'ao_vivo');
    await expect(indicador).toHaveAttribute('role', 'status');
    await expect(indicador).toBeEmpty();

    // Queda: o fluxo abre, entrega a abertura e o servidor o fecha; as tentativas seguintes falham.
    let tentativas = 0;
    await page.route(`${API}/v1/eventos`, async (rota) => {
      if (rota.request().method() !== 'GET') return rota.fallback();
      if (tentativas++ > 0) return rota.abort();
      await rota.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        headers: { 'Access-Control-Allow-Origin': ORIGEM_WEB },
        body: 'data: {"id":"1","instante":"2027-01-01T00:00:00.000Z","tipo":"conexao.aberta"}\n\n',
      });
    });
    await page.reload();

    await expect(indicador).toHaveText('Atualização ao vivo indisponível');
    await expect(indicador).not.toBeFocused();
    await expect(page.getByRole('heading', { name: 'Sua barbearia' })).toBeVisible();

    // Retorno: a reconexão automática volta a falar com a API.
    await page.unroute(`${API}/v1/eventos`);
    await expect(indicador).toHaveAttribute('data-ao-vivo', 'ao_vivo', { timeout: 40_000 });
  });
});
