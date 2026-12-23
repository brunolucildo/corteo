import { expect, type Page } from '@playwright/test';
import { API, SENHA, emailUnico, ipUnico } from '../api/auxiliar-autenticacao';

export { API, SENHA, emailUnico, ipUnico };

/**
 * O web chama a API direto do navegador. A API do E2E roda com `TRUST_PROXY=1`, então o
 * `X-Forwarded-For` define a origem do limite de tentativas: cada teste usa um IP fictício único
 * (nenhum teste bloqueia outro, nem entre execuções seguidas no mesmo banco). O cabeçalho é
 * acrescentado na rede, sem alterar o código da web. Vale para todas as abas do contexto.
 */
export async function usarIpUnico(page: Page, ip = ipUnico()): Promise<string> {
  await page.context().route(`${API}/**`, async (rota) => {
    await rota.continue({
      headers: { ...(await rota.request().allHeaders()), 'x-forwarded-for': ip },
    });
  });
  return ip;
}

export async function cadastrarPelaTela(page: Page, nome: string, email: string): Promise<void> {
  await page.goto('/cadastrar');
  await page.getByLabel('Nome').fill(nome);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(SENHA);
  await page.getByLabel(/termos de uso/).check();
  await page.getByLabel(/política de privacidade/).check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/entrar\?motivo=cadastrada/);
}

export async function entrarPelaTela(page: Page, email: string, senha = SENHA): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}
