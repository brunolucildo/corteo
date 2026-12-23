import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  API,
  comAcesso,
  corpoCadastro,
  criarSessao,
  emailUnico,
  entrar,
  ipUnico,
  SENHA,
} from './auxiliar-autenticacao';

// Isolamento entre barbearias pelo cabeçalho X-Barbearia (critérios 1 e 8 da spec 0005). A MESMA conta
// é administradora de A e de B; cada barbearia tem um cliente com nome próprio. Dados FICTÍCIOS,
// barbearias e contas pela CLI e pela API. Nada é impresso do .env.
const execFileAsync = promisify(execFile);
const CABECALHO = 'X-Barbearia';

function cli(nome: string): string {
  return fileURLToPath(new URL(`../../apps/api/dist/cli/${nome}.js`, import.meta.url));
}

async function rodarCli(
  nome: string,
  argumentos: string[],
): Promise<{ codigo: number; saida: string }> {
  try {
    const r = await execFileAsync(process.execPath, [cli(nome), ...argumentos], {
      env: process.env,
      encoding: 'utf8',
    });
    return { codigo: 0, saida: `${r.stdout}${r.stderr}` };
  } catch (erro) {
    const falha = erro as { code?: unknown; stdout?: string; stderr?: string };
    return {
      codigo: typeof falha.code === 'number' ? falha.code : -1,
      saida: `${falha.stdout ?? ''}${falha.stderr ?? ''}`,
    };
  }
}

async function criarBarbearia(rotulo: string): Promise<string> {
  const r = await rodarCli('criar-barbearia', [
    '--nome',
    `${rotulo} ${emailUnico().slice(0, 10)}`,
    '--fuso',
    'UTC',
  ]);
  expect(r.codigo, 'criar-barbearia deve sair com 0').toBe(0);
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
  expect(codigo).toBeDefined();
  return codigo!;
}

/** Cadastra a conta com nome próprio, para a lista mostrar quem é quem. */
async function cadastrarComNome(request: APIRequestContext, nome: string): Promise<string> {
  const email = emailUnico();
  const r = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(r.status()).toBe(201);
  return email;
}

/** Vincula a conta como administradora pela CLI, numa barbearia (id devolvido pela CLI). */
async function tornarAdministrador(email: string, codigo: string): Promise<string> {
  const r = await rodarCli('criar-administrador', ['--email', email, '--codigo', codigo]);
  expect(r.codigo, 'criar-administrador deve sair com 0').toBe(0);
  const id = /Barbearia: ([0-9a-f-]{36})/.exec(r.saida)?.[1];
  expect(id).toBeDefined();
  return id!;
}

/** Cliente com nome próprio, vinculado pelo código (POST /v1/vinculos). */
async function clienteNaBarbearia(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<void> {
  const email = await cadastrarComNome(request, nome);
  const login = await entrar(request, email, SENHA, ipUnico());
  expect(login.status()).toBe(200);
  const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
  const r = await request.post(`${API}/v1/vinculos`, {
    headers: { Authorization: `Bearer ${tokenAcesso}` },
    data: { codigo },
  });
  expect(r.status()).toBe(201);
}

async function listarAcessos(
  request: APIRequestContext,
  acesso: string,
  barbeariaId: string,
): Promise<{ id: string; nome: string; papel: string; ativo: boolean }[]> {
  const r = await request.get(`${API}/v1/acessos`, {
    headers: { ...comAcesso(acesso), [CABECALHO]: barbeariaId },
  });
  expect(r.status()).toBe(200);
  return (
    (await r.json()) as { itens: { id: string; nome: string; papel: string; ativo: boolean }[] }
  ).itens;
}

test.describe('API: isolamento entre barbearias pelo X-Barbearia (spec 0005, critérios 1 e 8)', () => {
  test('a mesma administradora de A e de B só enxerga cada barbearia pelo próprio cabeçalho; PATCH cruzado é 404', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const codigoA = await criarBarbearia(`Barbearia Alfa ${tag}`);
    const codigoB = await criarBarbearia(`Barbearia Beta ${tag}`);
    const nomeAdmin = `Admin Dupla ${tag}`;
    const nomeClienteA = `Cliente Alfa ${tag}`;
    const nomeClienteB = `Cliente Beta ${tag}`;

    // Uma conta, administradora nas duas barbearias.
    const email = await cadastrarComNome(request, nomeAdmin);
    const idA = await tornarAdministrador(email, codigoA);
    const idB = await tornarAdministrador(email, codigoB);
    expect(idA).not.toBe(idB);
    await clienteNaBarbearia(request, codigoA, nomeClienteA);
    await clienteNaBarbearia(request, codigoB, nomeClienteB);
    const { acesso } = await criarSessao(request, undefined, email);

    // Com o cabeçalho de A: só os dados de A (a administradora e o cliente de A).
    const doA = await listarAcessos(request, acesso, idA);
    expect(doA.map((i) => i.nome).sort()).toEqual([nomeAdmin, nomeClienteA].sort());
    expect(doA.map((i) => i.nome)).not.toContain(nomeClienteB);

    // Com o cabeçalho de B: só os dados de B.
    const doB = await listarAcessos(request, acesso, idB);
    expect(doB.map((i) => i.nome).sort()).toEqual([nomeAdmin, nomeClienteB].sort());
    expect(doB.map((i) => i.nome)).not.toContain(nomeClienteA);

    // PATCH com o cabeçalho de A e o id do vínculo de B: 404, e o vínculo de B fica igual.
    const vinculoClienteB = doB.find((i) => i.nome === nomeClienteB)!;
    const antes = { papel: vinculoClienteB.papel, ativo: vinculoClienteB.ativo };
    const cruzado = await request.patch(`${API}/v1/acessos/${vinculoClienteB.id}`, {
      headers: { ...comAcesso(acesso), [CABECALHO]: idA },
      data: { ativo: false },
    });
    expect(cruzado.status()).toBe(404);

    const depois = (await listarAcessos(request, acesso, idB)).find(
      (i) => i.id === vinculoClienteB.id,
    )!;
    expect({ papel: depois.papel, ativo: depois.ativo }).toEqual(antes);
  });
});
