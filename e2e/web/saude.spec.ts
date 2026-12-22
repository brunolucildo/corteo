import { expect, test, type Page } from '@playwright/test';
import { PORTA_API, PORTA_API_BANCO_FORA, PORTA_API_FORA } from '../portas';

// A web fala sempre com http://127.0.0.1:3100 (valor embutido no build). Para exercitar os
// cenários de erro com APIs reais, a requisição é redirecionada para outra instância real da API
// (banco fora) ou para uma porta sem ninguém escutando (API fora).
async function apontarParaApi(page: Page, porta: number): Promise<void> {
  await page.route(`http://127.0.0.1:${PORTA_API}/v1/saude`, (rota) =>
    rota.continue({ url: `http://127.0.0.1:${porta}/v1/saude` }),
  );
}

test.describe('página inicial: estado do sistema', () => {
  test('mostra "API e banco disponíveis" com API e banco reais no ar', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'Estado do sistema' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('API e banco disponíveis');
    await expect(page.getByText('Banco de dados')).toBeVisible();
    await expect(page.getByText('Indisponível')).toHaveCount(0);
  });

  test('mostra erro legível quando a API está fora', async ({ page }) => {
    await apontarParaApi(page, PORTA_API_FORA);
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 2 })).toHaveText('API indisponível');
    await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(String(PORTA_API_FORA));
  });

  test('mostra erro de banco (503) sem detalhes internos', async ({ page }) => {
    await apontarParaApi(page, PORTA_API_BANCO_FORA);
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 2 })).toHaveText('Banco de dados indisponível');
    await expect(page.getByText('Indisponível', { exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('postgresql://');
    await expect(page.locator('body')).not.toContainText('correlationId');
  });

  test('"Tentar novamente" recupera quando a API volta', async ({ page }) => {
    await page.route(
      `http://127.0.0.1:${PORTA_API}/v1/saude`,
      (rota) => rota.abort('connectionrefused'),
      {
        times: 1,
      },
    );
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('API indisponível');

    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(page.getByRole('heading', { level: 2 })).toHaveText('API e banco disponíveis');
  });

  test('região de estado é anunciada a leitores de tela', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('status')).toContainText('API e banco disponíveis');
    await expect(page.getByRole('main')).toBeVisible();
  });
});
