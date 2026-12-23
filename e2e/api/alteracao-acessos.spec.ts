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
  ipUnico,
} from './auxiliar-autenticacao';

// Barbearia e administradores pelas CLIs compiladas (papel administrativo, via DATABASE_ADMIN_URL do
// .env, nunca impresso). Dados FICTÍCIOS. Nomes únicos por teste para achar cada vínculo na lista.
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

/** Cria a barbearia pela CLI e devolve o código de entrada. */
async function criarBarbearia(): Promise<string> {
  const nome = `Barbearia Acessos ${emailUnico().slice(0, 12)}`;
  const r = await rodarCli('criar-barbearia', ['--nome', nome, '--fuso', 'UTC']);
  expect(r.codigo, 'criar-barbearia deve sair com 0').toBe(0);
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
  expect(codigo).toBeDefined();
  return codigo!;
}

/**
 * Cadastra a conta com nome próprio e a torna administradora pela CLI. Devolve o acesso da conta e o
 * id da barbearia (que a CLI imprime na vinculação).
 */
async function administrador(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<{ acesso: string; barbeariaId: string }> {
  const email = emailUnico();
  const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(cadastro.status()).toBe(201);
  const vinculo = await rodarCli('criar-administrador', ['--email', email, '--codigo', codigo]);
  expect(vinculo.codigo, 'criar-administrador deve sair com 0').toBe(0);
  const barbeariaId = /Barbearia: ([0-9a-f-]{36})/.exec(vinculo.saida)?.[1];
  expect(barbeariaId).toBeDefined();
  const { acesso } = await criarSessao(request, undefined, email);
  return { acesso, barbeariaId: barbeariaId! };
}

/** Id do vínculo pelo nome, lido da lista de acessos feita pelo próprio administrador. */
async function idDoAcesso(
  request: APIRequestContext,
  acesso: string,
  barbeariaId: string,
  nome: string,
): Promise<string> {
  const r = await request.get(`${API}/v1/acessos`, {
    headers: { ...comAcesso(acesso), [CABECALHO]: barbeariaId },
  });
  expect(r.status()).toBe(200);
  const itens = ((await r.json()) as { itens: { id: string; nome: string }[] }).itens;
  const achado = itens.find((i) => i.nome === nome);
  expect(achado, `vínculo de ${nome} na lista`).toBeDefined();
  return achado!.id;
}

function alterar(
  request: APIRequestContext,
  acesso: string,
  barbeariaId: string,
  vinculoId: string,
  corpo: Record<string, unknown>,
) {
  return request.patch(`${API}/v1/acessos/${vinculoId}`, {
    headers: { ...comAcesso(acesso), [CABECALHO]: barbeariaId },
    data: corpo,
  });
}

test.describe('API: alterar acesso (PATCH /v1/acessos/{id}, R7 e R8)', () => {
  test('desativado perde o acesso com o mesmo token (403); reativado volta (200); último administrador é 409', async ({
    request,
  }) => {
    const codigo = await criarBarbearia();
    const tag = emailUnico().slice(0, 10);
    const nomeUm = `Admin Um ${tag}`;
    const nomeDois = `Admin Dois ${tag}`;
    const um = await administrador(request, codigo, nomeUm);
    const dois = await administrador(request, codigo, nomeDois);
    const barbeariaId = um.barbeariaId;
    expect(dois.barbeariaId).toBe(barbeariaId);
    const idUm = await idDoAcesso(request, um.acesso, barbeariaId, nomeUm);
    const idDois = await idDoAcesso(request, um.acesso, barbeariaId, nomeDois);

    // 1) O primeiro administrador desativa o segundo.
    const desativado = await alterar(request, um.acesso, barbeariaId, idDois, { ativo: false });
    expect(desativado.status()).toBe(200);
    expect(await desativado.json()).toMatchObject({ id: idDois, ativo: false });
    // Mesmo token do segundo: a guarda nega, porque o vínculo deixou de estar ativo.
    const comTokenDesativado = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(dois.acesso), [CABECALHO]: barbeariaId },
    });
    expect(comTokenDesativado.status()).toBe(403);

    // 2) Reativado volta a 200 com o mesmo token.
    const reativado = await alterar(request, um.acesso, barbeariaId, idDois, { ativo: true });
    expect(reativado.status()).toBe(200);
    const deVolta = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(dois.acesso), [CABECALHO]: barbeariaId },
    });
    expect(deVolta.status()).toBe(200);

    // 3) Desativa o segundo de novo: o primeiro fica como único administrador ativo.
    expect(
      (await alterar(request, um.acesso, barbeariaId, idDois, { ativo: false })).status(),
    ).toBe(200);

    // 4) Último administrador: não pode se desativar nem se rebaixar (409).
    const sozinhoDesativa = await alterar(request, um.acesso, barbeariaId, idUm, { ativo: false });
    expect(sozinhoDesativa.status()).toBe(409);
    const sozinhoRebaixa = await alterar(request, um.acesso, barbeariaId, idUm, {
      papel: 'cliente',
    });
    expect(sozinhoRebaixa.status()).toBe(409);
    // O único administrador continua com acesso.
    const aindaAcessa = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(um.acesso), [CABECALHO]: barbeariaId },
    });
    expect(aindaAcessa.status()).toBe(200);

    // 5) Corpo sem campos úteis é 400.
    expect((await alterar(request, um.acesso, barbeariaId, idUm, {})).status()).toBe(400);
  });
});
