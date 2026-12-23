import { expect, test } from '@playwright/test';
import { cadastrar } from '../api/auxiliar-autenticacao';
import { aguardarMensagens, tokenDaMensagem } from '../api/auxiliar-email';
import { SENHA, emailUnico, entrarPelaTela, usarIpUnico } from './auxiliar-web';

const NOVA_SENHA = 'Nova#Senha2026';

test.describe('web: recuperação de senha (R8)', () => {
  test('fluxo completo: link em Entrar → solicitar → abrir o link → redefinir → logar com a nova senha', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);

    await page.goto('/entrar');
    await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
    await expect(page).toHaveURL(/\/esqueci-senha$/);
    await expect(page.locator('form')).toHaveAttribute('method', 'post');

    await page.getByLabel('E-mail').fill(email);
    await page.getByRole('button', { name: 'Enviar link' }).click();
    await expect(page.getByRole('status')).toContainText('Se existir uma conta com esse e-mail');

    const [mensagem] = await aguardarMensagens(email, 1);
    if (!mensagem) throw new Error('sem mensagem capturada');
    const token = tokenDaMensagem(mensagem);
    // O token vai no FRAGMENTO, nunca na query.
    expect(mensagem.corpo).toContain(`/redefinir-senha#token=${token}`);
    expect(mensagem.corpo).not.toContain('?token=');

    const resposta = await page.goto(`/redefinir-senha#token=${token}`);
    expect(resposta?.headers()['referrer-policy']).toBe('no-referrer');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Definir nova senha');
    // Depois de aberta, a URL não tem mais o token.
    await expect(page).toHaveURL(/\/redefinir-senha$/);
    expect(page.url()).not.toContain('token');
    await expect(page.locator('form')).toHaveAttribute('method', 'post');

    await page.getByLabel('Nova senha').fill(NOVA_SENHA);
    await page.getByRole('button', { name: 'Definir nova senha' }).click();
    await expect(page).toHaveURL(/\/entrar\?motivo=senha-redefinida/);
    await expect(page.getByRole('status')).toContainText('Senha redefinida');

    // A senha antiga deixou de valer; a nova entra.
    await entrarPelaTela(page, email, SENHA);
    await expect(page.locator('main [role="alert"]')).toHaveText('E-mail ou senha incorretos.');
    await entrarPelaTela(page, email, NOVA_SENHA);
    await expect(page).toHaveURL(/\/area$/);
  });

  test('e-mail sem conta: mesma mensagem neutra', async ({ page }) => {
    await usarIpUnico(page);
    await page.goto('/esqueci-senha');
    await page.getByLabel('E-mail').fill(emailUnico());
    await page.getByRole('button', { name: 'Enviar link' }).click();
    await expect(page.getByRole('status')).toContainText('Se existir uma conta com esse e-mail');
  });

  test('solicitar com e-mail malformado mostra o erro no campo', async ({ page }) => {
    await usarIpUnico(page);
    await page.goto('/esqueci-senha');
    await page.getByLabel('E-mail').fill('nao-e-email');
    await page.getByRole('button', { name: 'Enviar link' }).click();
    await expect(page.getByLabel('E-mail')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#email-erro')).not.toBeEmpty();
  });

  test('link inválido: mensagem com "pedir novo link"', async ({ page }) => {
    await usarIpUnico(page);
    await page.goto(`/redefinir-senha#token=${'A'.repeat(43)}`);
    await page.getByLabel('Nova senha').fill(NOVA_SENHA);
    await page.getByRole('button', { name: 'Definir nova senha' }).click();

    await expect(page.locator('main [role="alert"]')).toContainText('Link inválido ou expirado');
    await page.getByRole('link', { name: 'Pedir novo link' }).click();
    await expect(page).toHaveURL(/\/esqueci-senha$/);
  });

  test('sem token na URL: mensagem com "pedir novo link"', async ({ page }) => {
    await page.goto('/redefinir-senha');
    await expect(page.locator('main [role="alert"]')).toContainText('Link inválido');
    await expect(page.getByRole('link', { name: 'Pedir novo link' })).toBeVisible();
  });

  test('só o fragmento muda (segundo link na mesma aba): lê o novo token e limpa a URL', async ({
    page,
  }) => {
    await page.goto('/redefinir-senha');
    await expect(page.locator('main [role="alert"]')).toContainText('Link inválido');

    // Mesma página, outro fragmento: navegação no mesmo documento (dispara `hashchange`).
    await page.goto(`/redefinir-senha#token=${'B'.repeat(43)}`);

    await expect(page.getByLabel('Nova senha')).toBeVisible();
    await expect(page).toHaveURL(/\/redefinir-senha$/);
    expect(page.url()).not.toContain('token');
  });

  test('senha fora da política: erro no campo, o link continua valendo e a senha forte conclui', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const email = emailUnico();
    expect((await cadastrar(request, email)).status()).toBe(201);
    await page.goto('/esqueci-senha');
    await page.getByLabel('E-mail').fill(email);
    await page.getByRole('button', { name: 'Enviar link' }).click();
    const [mensagem] = await aguardarMensagens(email, 1);
    if (!mensagem) throw new Error('sem mensagem capturada');

    await page.goto(`/redefinir-senha#token=${tokenDaMensagem(mensagem)}`);
    await page.getByLabel('Nova senha').fill('fraca');
    await page.getByRole('button', { name: 'Definir nova senha' }).click();
    const campo = page.getByLabel('Nova senha');
    await expect(campo).toHaveAttribute('aria-invalid', 'true');
    await expect(campo).toBeFocused();
    await expect(page.locator('#senha-erro')).not.toBeEmpty();
    await expect(page).toHaveURL(/\/redefinir-senha$/);

    await campo.fill(NOVA_SENHA);
    await page.getByRole('button', { name: 'Definir nova senha' }).click();
    await expect(page).toHaveURL(/\/entrar\?motivo=senha-redefinida/);
  });

  test('429 ao pedir demais: mostra o tempo de espera', async ({ page }) => {
    await usarIpUnico(page);
    const email = emailUnico();
    await page.goto('/esqueci-senha');
    for (let i = 0; i < 3; i++) {
      await page.getByLabel('E-mail').fill(email);
      await page.getByRole('button', { name: 'Enviar link' }).click();
      await expect(page.getByRole('status')).toBeVisible();
      await page.goto('/esqueci-senha');
    }
    await page.getByLabel('E-mail').fill(email);
    await page.getByRole('button', { name: 'Enviar link' }).click();
    await expect(page.locator('main [role="alert"]')).toContainText('Muitas tentativas');
    await expect(page.locator('main [role="alert"]')).toContainText('minuto');
  });
});
