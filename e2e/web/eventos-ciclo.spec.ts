import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type Request as PedidoDoNavegador,
} from '@playwright/test';
import {
  API,
  corpoCadastro,
  emailUnico,
  entrar,
  ipUnico,
  SENHA,
} from '../api/auxiliar-autenticacao';
import { administradorCli, criarBarbeariaCli } from './auxiliar-barbearias';
import { entrarPelaTela, usarIpUnico } from './auxiliar-web';

// Ciclo de vida da conexão `GET /v1/eventos` na web (spec 0013): aba oculta fecha e voltar reabre, sair
// fecha, trocar de barbearia reabre na nova. O navegador não expõe o fluxo aberto; quem o conta é o
// próprio Playwright (pedido iniciado, terminado ou cancelado). Dados FICTÍCIOS; sem datas fixas.

const EXPRESSAO_LER_ESCOLHA = "window.localStorage.getItem('corteo.barbearia')";
const EXPRESSAO_OCULTAR = `(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
})()`;
const EXPRESSAO_MOSTRAR = `(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
})()`;

/** Conexões de `GET /v1/eventos` que o navegador tem abertas agora, com o `X-Barbearia` de cada uma. */
function vigiarFluxos(page: Page) {
  const abertas = new Map<PedidoDoNavegador, string>();
  const soltar = (pedido: PedidoDoNavegador): void => {
    abertas.delete(pedido);
  };
  page.on('request', (pedido) => {
    if (pedido.method() === 'GET' && pedido.url() === `${API}/v1/eventos`) {
      abertas.set(pedido, pedido.headers()['x-barbearia'] ?? '');
    }
  });
  page.on('requestfinished', soltar);
  page.on('requestfailed', soltar);
  return { barbearias: (): string[] => [...abertas.values()] };
}

/** Conta com os vínculos pedidos, criada pela API; a entrada usa o código de cada barbearia. */
async function contaComVinculos(request: APIRequestContext, codigos: string[]): Promise<string> {
  const email = emailUnico();
  const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome: 'Pessoa Ciclo' }),
  });
  expect(cadastro.status()).toBe(201);
  const login = await entrar(request, email, SENHA, ipUnico());
  expect(login.status()).toBe(200);
  const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
  for (const codigo of codigos) {
    const vinculo = await request.post(`${API}/v1/vinculos`, {
      headers: { Authorization: `Bearer ${tokenAcesso}` },
      data: { codigo },
    });
    expect(vinculo.status()).toBe(201);
  }
  return email;
}

test.describe('web: ciclo da atualização ao vivo', () => {
  test('aba oculta fecha a conexão e, ao voltar, reabre e fica ao vivo', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page, ipUnico());
    const { codigo } = await criarBarbeariaCli('Barbearia Aba Oculta');
    const { email } = await administradorCli(request, codigo, 'Pessoa Aba');
    const fluxos = vigiarFluxos(page);
    const indicador = page.locator('[data-ao-vivo]');

    await entrarPelaTela(page, email);
    await expect(indicador).toHaveAttribute('data-ao-vivo', 'ao_vivo');
    await expect.poll(() => fluxos.barbearias().length).toBe(1);

    await page.evaluate(EXPRESSAO_OCULTAR);
    await expect.poll(() => fluxos.barbearias().length).toBe(0);

    await page.evaluate(EXPRESSAO_MOSTRAR);
    await expect.poll(() => fluxos.barbearias().length).toBe(1);
    await expect(indicador).toHaveAttribute('data-ao-vivo', 'ao_vivo', { timeout: 20_000 });
  });

  test('sair fecha a conexão e ela não volta', async ({ page, request }) => {
    await usarIpUnico(page, ipUnico());
    const { codigo } = await criarBarbeariaCli('Barbearia Sair Ao Vivo');
    const { email } = await administradorCli(request, codigo, 'Pessoa Sair');
    const fluxos = vigiarFluxos(page);

    await entrarPelaTela(page, email);
    await expect(page.locator('[data-ao-vivo]')).toHaveAttribute('data-ao-vivo', 'ao_vivo');
    await expect.poll(() => fluxos.barbearias().length).toBe(1);

    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/entrar\?motivo=saiu/);
    await expect.poll(() => fluxos.barbearias().length).toBe(0);
  });

  test('trocar de barbearia fecha a conexão antiga e abre uma na nova', async ({
    page,
    request,
  }) => {
    await usarIpUnico(page, ipUnico());
    const x = await criarBarbeariaCli('Barbearia Troca Xis');
    const y = await criarBarbeariaCli('Barbearia Troca Ipsilon');
    const email = await contaComVinculos(request, [x.codigo, y.codigo]);
    const fluxos = vigiarFluxos(page);

    await entrarPelaTela(page, email);
    await expect(page).toHaveURL(/\/area\/barbearias$/);
    await page.getByRole('button', { name: `Escolher barbearia ${x.nome}` }).click();
    await expect(page).toHaveURL(/\/area$/);
    await expect.poll(() => fluxos.barbearias().length).toBe(1);
    const idX = await page.evaluate(EXPRESSAO_LER_ESCOLHA);
    expect(idX).toBeTruthy();
    expect(fluxos.barbearias()).toEqual([idX]);

    await page.getByRole('link', { name: 'Trocar ou adicionar barbearia' }).click();
    await expect(page).toHaveURL(/\/area\/barbearias$/);
    await page.getByRole('button', { name: `Escolher barbearia ${y.nome}` }).click();
    await expect(page).toHaveURL(/\/area$/);
    await expect(page.getByText(y.nome, { exact: true })).toBeVisible();

    const idY = await page.evaluate(EXPRESSAO_LER_ESCOLHA);
    expect(idY).not.toBe(idX);
    await expect.poll(() => fluxos.barbearias()).toEqual([idY]);
  });
});
