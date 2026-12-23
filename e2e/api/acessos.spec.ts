import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import {
  API,
  cadastrar,
  comAcesso,
  criarSessao,
  emailUnico,
  ipUnico,
} from './auxiliar-autenticacao';

// Barbearias e administradores são criados pelas CLIs compiladas (papel administrativo, via
// DATABASE_ADMIN_URL do .env, que nunca é impresso). Dados FICTÍCIOS.
const execFileAsync = promisify(execFile);
const CABECALHO = 'X-Barbearia';
const NOME_CONTA = 'Pessoa Ficticia';

function cli(nome: string): string {
  return fileURLToPath(new URL(`../../apps/api/dist/cli/${nome}.js`, import.meta.url));
}

interface SaidaCli {
  codigo: number;
  saida: string;
}

async function rodarCli(nome: string, argumentos: string[]): Promise<SaidaCli> {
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

/** Cria a barbearia pela CLI e devolve o código de entrada gerado. */
async function criarBarbearia(nome: string): Promise<string> {
  const r = await rodarCli('criar-barbearia', ['--nome', nome, '--fuso', 'UTC']);
  expect(r.codigo, 'criar-barbearia deve sair com 0 (o banco e as migrations estão no ar?)').toBe(
    0,
  );
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
  expect(codigo).toBeDefined();
  return codigo!;
}

/** Vincula a conta (já cadastrada pela API) como administradora e devolve o id da barbearia. */
async function tornarAdministrador(email: string, codigo: string): Promise<string> {
  const r = await rodarCli('criar-administrador', ['--email', email, '--codigo', codigo]);
  expect(r.codigo, 'criar-administrador deve sair com 0').toBe(0);
  const id = /Barbearia: ([0-9a-f-]{36})/.exec(r.saida)?.[1];
  expect(id).toBeDefined();
  return id!;
}

test.describe('API: X-Barbearia vale na RLS (GET /v1/acessos)', () => {
  test.beforeAll(() => {
    expect(
      process.env['DATABASE_ADMIN_URL'],
      'DATABASE_ADMIN_URL precisa estar no .env (veja .env.example)',
    ).toBeTruthy();
  });

  test('administrador da A lê os acessos da A (200); a B é 403; sem cabeçalho é 400', async ({
    request,
  }) => {
    const codigoA = await criarBarbearia('Barbearia A Ficticia');
    const codigoB = await criarBarbearia('Barbearia B Ficticia');
    const emailAdminA = emailUnico();
    const emailAdminB = emailUnico();
    expect((await cadastrar(request, emailAdminA)).status()).toBe(201);
    expect((await cadastrar(request, emailAdminB)).status()).toBe(201);
    const idA = await tornarAdministrador(emailAdminA, codigoA);
    const idB = await tornarAdministrador(emailAdminB, codigoB);
    const { acesso: tokenAdminA } = await criarSessao(request, undefined, emailAdminA);
    const { acesso: tokenAdminB } = await criarSessao(request, undefined, emailAdminB);

    // A: o administrador da A lê a própria barbearia.
    const lendoA = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(tokenAdminA), [CABECALHO]: idA },
    });
    expect(lendoA.status()).toBe(200);
    expect(lendoA.headers()['cache-control']).toBe('no-store');
    const corpoA = (await lendoA.json()) as {
      itens: { nome: string; papel: string; ativo: boolean }[];
      total: number;
      pagina: number;
      tamanho: number;
    };
    expect(corpoA).toMatchObject({ total: 1, pagina: 1, tamanho: 20 });
    expect(corpoA.itens).toEqual([
      expect.objectContaining({ nome: NOME_CONTA, papel: 'administrador', ativo: true }),
    ]);
    // Lista sem e-mail: nem o da própria conta aparece.
    expect(JSON.stringify(corpoA)).not.toContain(emailAdminA);

    // B: o mesmo administrador, com o cabeçalho da B, é recusado (sem vínculo nessa barbearia).
    const lendoB = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(tokenAdminA), [CABECALHO]: idB },
    });
    expect(lendoB.status()).toBe(403);
    expect(lendoB.headers()['content-type']).toContain('application/problem+json');

    // Simetria: o administrador da B lê a B e não lê a A.
    const bLeB = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(tokenAdminB), [CABECALHO]: idB },
    });
    expect(bLeB.status()).toBe(200);
    const bLeA = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(tokenAdminB), [CABECALHO]: idA },
    });
    expect(bLeA.status()).toBe(403);

    // Sem o cabeçalho (e com cabeçalho que não é UUID): 400, antes de qualquer consulta.
    const semCabecalho = await request.get(`${API}/v1/acessos`, {
      headers: comAcesso(tokenAdminA),
    });
    expect(semCabecalho.status()).toBe(400);
    const naoUuid = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(tokenAdminA), [CABECALHO]: 'nao-e-um-uuid' },
    });
    expect(naoUuid.status()).toBe(400);

    // Sem token: 401 mesmo com o cabeçalho da A.
    const semToken = await request.get(`${API}/v1/acessos`, { headers: { [CABECALHO]: idA } });
    expect(semToken.status()).toBe(401);
  });

  test('conta sem nenhum vínculo recebe 403 na barbearia, mesmo com o cabeçalho certo', async ({
    request,
  }) => {
    const codigo = await criarBarbearia('Barbearia Sem Admin Ficticia');
    const emailAdmin = emailUnico();
    expect((await cadastrar(request, emailAdmin)).status()).toBe(201);
    const idSemAdmin = await tornarAdministrador(emailAdmin, codigo);
    const emailSemVinculo = emailUnico();
    expect((await cadastrar(request, emailSemVinculo, ipUnico())).status()).toBe(201);
    const { acesso } = await criarSessao(request, undefined, emailSemVinculo);

    const r = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(acesso), [CABECALHO]: idSemAdmin },
    });

    expect(r.status()).toBe(403);
  });
});
