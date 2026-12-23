import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  criarClienteApi,
  VERSAO_PRIVACIDADE,
  VERSAO_TERMOS,
  type ArmazenamentoRenovacao,
} from '../../packages/cliente-api/src/index';
import { API, cadastrar, emailUnico, ipUnico, linhaDoCookie, SENHA } from './auxiliar-autenticacao';

// Integração do cliente em modo `corpo` (app nativo) contra a API real. Dados FICTÍCIOS.
// O cliente é o mesmo de `packages/cliente-api`, com um armazenamento em memória no lugar do cofre.
const execFileAsync = promisify(execFile);

function cli(nome: string): string {
  return fileURLToPath(new URL(`../../apps/api/dist/cli/${nome}.js`, import.meta.url));
}

/** Cria uma barbearia pela CLI (papel administrativo) e devolve o código de entrada. */
async function criarBarbearia(nome: string): Promise<string> {
  const { stdout, stderr } = await execFileAsync(
    process.execPath,
    [cli('criar-barbearia'), '--nome', nome, '--fuso', 'UTC'],
    { env: process.env, encoding: 'utf8' },
  );
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(`${stdout}${stderr}`)?.[1];
  expect(codigo, 'a CLI deve devolver o código de entrada').toBeDefined();
  return codigo!;
}

/** Cofre em memória; `valor` é o que ficaria no armazenamento seguro do aparelho. */
function cofre(inicial: string | null = null) {
  const estado = { valor: inicial };
  const porta: ArmazenamentoRenovacao = {
    ler: async () => estado.valor,
    gravar: async (token) => {
      estado.valor = token;
    },
    apagar: async () => {
      estado.valor = null;
    },
  };
  return { porta, estado };
}

/** Cliente no modo corpo, com um IP fictício próprio (o limite de tentativas é por origem no E2E). */
function clienteCorpo(armazenamento: ArmazenamentoRenovacao) {
  return criarClienteApi(API, {
    modo: 'corpo',
    armazenamento,
    cabecalhos: { 'User-Agent': 'Corteo (Android)', 'X-Forwarded-For': ipUnico() },
  });
}

async function contaCadastrada(request: APIRequestContext): Promise<string> {
  const email = emailUnico();
  expect((await cadastrar(request, email)).status()).toBe(201);
  return email;
}

test.describe('cliente no modo corpo contra a API real', () => {
  test('entrar devolve o refresh no corpo, sem cookie, e a sessão reabre com o guardado', async ({
    request,
  }) => {
    const email = await contaCadastrada(request);
    const cofreA = cofre();
    const app = clienteCorpo(cofreA.porta);

    const entrou = await app.entrar(email, SENHA);
    expect(entrou.ok).toBe(true);
    expect(cofreA.estado.valor).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const conta = await app.obterConta();
    expect(conta.ok && conta.dados.email).toBe(email);

    // Outra instância (como ao reabrir o app) com o mesmo cofre: renova e gira o refresh.
    const anterior = cofreA.estado.valor;
    const reaberto = clienteCorpo(cofreA.porta);
    expect(await reaberto.restaurarSessao()).toBe('ativa');
    expect(cofreA.estado.valor).not.toBe(anterior);
    const contaReaberta = await reaberto.obterConta();
    expect(contaReaberta.ok && contaReaberta.dados.email).toBe(email);

    // O refresh anterior foi girado: a API o recusa (reuso de refresh girado é tratado como ataque).
    const reapresentado = await request.post(`${API}/v1/autenticacao/renovar`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: { tokenRenovacao: anterior },
    });
    expect(reapresentado.status()).toBe(401);
  });

  test('a resposta de entrar no modo corpo não traz cookie de refresh', async ({ request }) => {
    const email = await contaCadastrada(request);
    const resposta = await request.post(`${API}/v1/autenticacao/entrar`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: { email, senha: SENHA, modo: 'corpo' },
    });

    expect(resposta.status()).toBe(200);
    const corpo = (await resposta.json()) as { tokenRenovacao?: string };
    expect(corpo.tokenRenovacao).toHaveLength(43);
    expect(resposta.headersArray().some((h) => h.value.startsWith('corteo_refresh='))).toBe(false);
    expect(() => linhaDoCookie(resposta)).toThrow('resposta sem o cookie de refresh');
  });

  test('três chamadas simultâneas geram uma só renovação (a sessão segue válida)', async ({
    request,
  }) => {
    const email = await contaCadastrada(request);
    const cofreA = cofre();
    const app = clienteCorpo(cofreA.porta);
    await app.entrar(email, SENHA);
    const antes = cofreA.estado.valor;
    const reaberto = clienteCorpo(cofreA.porta);

    const resultados = await Promise.all([
      reaberto.obterConta(),
      reaberto.obterConta(),
      reaberto.obterConta(),
    ]);

    expect(resultados.every((r) => r.ok)).toBe(true);
    // Se houvesse três renovações, a segunda reapresentaria um refresh já girado (401 e sessão perdida).
    expect(cofreA.estado.valor).not.toBe(antes);
  });

  test('sair revoga o refresh no servidor e apaga o guardado', async ({ request }) => {
    const email = await contaCadastrada(request);
    const cofreA = cofre();
    const app = clienteCorpo(cofreA.porta);
    await app.entrar(email, SENHA);
    const token = cofreA.estado.valor;

    expect((await app.sair()).ok).toBe(true);
    expect(cofreA.estado.valor).toBeNull();

    const reapresentado = await request.post(`${API}/v1/autenticacao/renovar`, {
      headers: { 'X-Forwarded-For': ipUnico() },
      data: { tokenRenovacao: token },
    });
    expect(reapresentado.status()).toBe(401);
    expect(await clienteCorpo(cofreA.porta).restaurarSessao()).toBe('anonima');
  });

  test('código: entra na barbearia, usa a escolhida em X-Barbearia e recusa a que não é sua', async ({
    request,
  }) => {
    const codigo = await criarBarbearia(`Barbearia Corpo ${emailUnico().slice(0, 14)}`);
    const email = await contaCadastrada(request);
    const app = clienteCorpo(cofre().porta);
    await app.entrar(email, SENHA);

    const vinculo = await app.entrarPorCodigo(codigo);
    expect(vinculo.ok).toBe(true);
    const barbeariaId = vinculo.ok ? vinculo.dados.barbeariaId : '';

    const servicos = await app.listarServicos(barbeariaId, { tamanho: 1 });
    expect(servicos.ok).toBe(true);

    const alheia = await app.listarServicos('00000000-0000-4000-8000-000000000001', {
      tamanho: 1,
    });
    expect(alheia.ok).toBe(false);
    expect(!alheia.ok && alheia.erro.tipo).toMatch(/^(proibido|nao_encontrado)$/);
  });

  test('código inexistente vira "não encontrada"; repetir o vínculo vira conflito', async ({
    request,
  }) => {
    const codigo = await criarBarbearia(`Barbearia Repetida ${emailUnico().slice(0, 12)}`);
    const email = await contaCadastrada(request);
    const app = clienteCorpo(cofre().porta);
    await app.entrar(email, SENHA);

    const inexistente = await app.entrarPorCodigo('ZZZZZZZZ');
    expect(!inexistente.ok && inexistente.erro.tipo).toBe('nao_encontrado');

    expect((await app.entrarPorCodigo(codigo)).ok).toBe(true);
    const repetido = await app.entrarPorCodigo(codigo);
    expect(!repetido.ok && repetido.erro.tipo).toBe('conflito');
  });

  test('o cadastro pelo cliente envia as versões de documentos que a API aceita', async () => {
    const app = clienteCorpo(cofre().porta);
    const resultado = await app.cadastrarConta({
      nome: 'Pessoa Ficticia',
      email: emailUnico(),
      senha: SENHA,
      termosVersao: VERSAO_TERMOS,
      privacidadeVersao: VERSAO_PRIVACIDADE,
    });
    expect(resultado.ok).toBe(true);
  });
});
