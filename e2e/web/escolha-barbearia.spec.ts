import { expect, test } from '@playwright/test';
import {
  API,
  corpoCadastro,
  entrar,
  emailUnico,
  ipUnico,
  SENHA,
} from '../api/auxiliar-autenticacao';
import { criarBarbeariaCli } from './auxiliar-barbearias';
import { entrarPelaTela, usarIpUnico } from './auxiliar-web';

// A leitura do localStorage vai como texto: o tsconfig do E2E não tem a lib DOM.
const LER_ESCOLHA = "window.localStorage.getItem('corteo.barbearia')";

// R11, persistência da escolha de barbearia: conta que JÁ tem dois vínculos entra, é levada à escolha,
// escolhe, e a escolha continua depois de recarregar. Preparação pela CLI e pela API; interação pela tela.
// Dados FICTÍCIOS e nomes únicos por teste.

test.describe('web: escolha de barbearia persiste (R11)', () => {
  test('conta com dois vínculos: login leva à escolha, escolha vai para /area e sobrevive ao recarregar', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page);
    const x = await criarBarbeariaCli('Barbearia Persiste Xis');
    const y = await criarBarbeariaCli('Barbearia Persiste Ipsilon');

    // Conta criada pela API e vinculada às duas barbearias pelo código (POST /v1/vinculos).
    const email = emailUnico();
    const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: corpoCadastro(email, { nome: 'Pessoa Persistente' }),
    });
    expect(cadastro.status()).toBe(201);
    const login = await entrar(request, email, SENHA, ipUnico());
    expect(login.status()).toBe(200);
    const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
    for (const codigo of [x.codigo, y.codigo]) {
      const vinculo = await request.post(`${API}/v1/vinculos`, {
        headers: { Authorization: `Bearer ${tokenAcesso}` },
        data: { codigo },
      });
      expect(vinculo.status()).toBe(201);
    }

    // Entra pela tela: sem escolha salva, a conta é levada à lista de barbearias.
    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area\/barbearias$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Barbearias' })).toBeVisible();

    // Escolhe a segunda: volta a /area com a barbearia escolhida.
    await page.getByRole('button', { name: `Escolher barbearia ${y.nome}` }).click();
    await expect(page).toHaveURL(/\/area$/);
    await expect(page.getByRole('heading', { name: 'Sua barbearia' })).toBeVisible();
    await expect(page.getByText(y.nome, { exact: true })).toBeVisible();

    // A escolha fica salva no navegador.
    const salva = await page.evaluate(LER_ESCOLHA);
    expect(salva).toBeTruthy();

    // Recarrega: continua em /area, sem voltar à lista, com a mesma barbearia.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sua barbearia' })).toBeVisible();
    await expect(page.getByText(y.nome, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/area$/);
    await expect(page.getByText(x.nome, { exact: true })).toHaveCount(0);
    expect(await page.evaluate(LER_ESCOLHA)).toBe(salva);
  });
});
