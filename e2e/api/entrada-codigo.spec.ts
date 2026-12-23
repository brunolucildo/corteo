import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { API, cadastrar, comAcesso, criarSessao, emailUnico } from './auxiliar-autenticacao';

// Barbearias e administradores pelas CLIs compiladas (papel administrativo, via DATABASE_ADMIN_URL do
// .env, nunca impresso). Desativar barbearia é preparação de cenário pelo mesmo papel (não há CLI).
// Dados FICTÍCIOS. O limite de tentativas é por CONTA: cada teste cria contas próprias.
const execFileAsync = promisify(execFile);

interface ClienteSql {
  connect(): Promise<void>;
  query(texto: string, valores?: unknown[]): Promise<unknown>;
  end(): Promise<void>;
}

const requerDaApi = createRequire(
  fileURLToPath(new URL('../../apps/api/package.json', import.meta.url)),
);
const { Client } = requerDaApi('pg') as {
  Client: new (opcoes: { connectionString: string }) => ClienteSql;
};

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

/** Cria a barbearia pela CLI com nome único e devolve o código de entrada. */
async function criarBarbearia(nome: string): Promise<string> {
  const r = await rodarCli('criar-barbearia', ['--nome', nome, '--fuso', 'UTC']);
  expect(r.codigo, 'criar-barbearia deve sair com 0').toBe(0);
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
  expect(codigo).toBeDefined();
  return codigo!;
}

/** Preparação do cenário pelo papel administrativo. */
async function comBancoAdmin<T>(executar: (cliente: ClienteSql) => Promise<T>): Promise<T> {
  const url = process.env['DATABASE_ADMIN_URL'];
  expect(url, 'DATABASE_ADMIN_URL precisa estar no .env (veja .env.example)').toBeTruthy();
  const cliente = new Client({ connectionString: url! });
  await cliente.connect();
  try {
    return await executar(cliente);
  } finally {
    await cliente.end();
  }
}

async function entrarComCodigo(
  request: APIRequestContext,
  acesso: string,
  codigo: string | undefined,
): Promise<{ status: number; corpo: unknown; cabecalhos: Record<string, string> }> {
  const r = await request.post(`${API}/v1/vinculos`, {
    headers: comAcesso(acesso),
    data: codigo === undefined ? {} : { codigo },
  });
  const texto = await r.text();
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    corpo = texto;
  }
  return { status: r.status(), corpo, cabecalhos: r.headers() };
}

/** Conta nova (cadastro pela API) e acesso dela. */
async function contaComAcesso(
  request: APIRequestContext,
): Promise<{ email: string; acesso: string }> {
  const email = emailUnico();
  expect((await cadastrar(request, email)).status()).toBe(201);
  const { acesso } = await criarSessao(request, undefined, email);
  return { email, acesso };
}

test.describe('API: entrar por código (POST /v1/vinculos, R5)', () => {
  test('201 cria o vínculo de cliente; a conta cliente é recusada em GET /v1/acessos (403)', async ({
    request,
  }) => {
    const codigo = await criarBarbearia(`Barbearia Cliente ${emailUnico().slice(0, 12)}`);
    const { acesso } = await contaComAcesso(request);

    const r = await entrarComCodigo(request, acesso, codigo.toLowerCase());

    expect(r.status).toBe(201);
    expect(r.cabecalhos['cache-control']).toBe('no-store');
    const vinculo = r.corpo as { barbeariaId: string; barbeariaNome: string; papel: string };
    expect(vinculo.papel).toBe('cliente');
    expect(typeof vinculo.barbeariaId).toBe('string');

    // A conta aparece na lista de vínculos (R13) como cliente.
    const lista = await request.get(`${API}/v1/vinculos`, { headers: comAcesso(acesso) });
    const itens = ((await lista.json()) as { itens: { barbeariaId: string; papel: string }[] })
      .itens;
    expect(itens).toEqual([
      expect.objectContaining({ barbeariaId: vinculo.barbeariaId, papel: 'cliente' }),
    ]);

    // Cliente não gerencia: GET /v1/acessos nesta barbearia é 403.
    const acessos = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(acesso), 'X-Barbearia': vinculo.barbeariaId },
    });
    expect(acessos.status()).toBe(403);
  });

  test('409 quando a conta já tem vínculo (ativo), com a mesma mensagem', async ({ request }) => {
    const codigo = await criarBarbearia(`Barbearia Repetida ${emailUnico().slice(0, 12)}`);
    const { acesso } = await contaComAcesso(request);
    expect((await entrarComCodigo(request, acesso, codigo)).status).toBe(201);

    const repetida = await entrarComCodigo(request, acesso, codigo);

    expect(repetida.status).toBe(409);
    expect(JSON.stringify(repetida.corpo)).toContain('já tem vínculo com esta barbearia');
  });

  test('vínculo inativo não é reativado: 409 e a lista continua sem ele', async ({ request }) => {
    const nome = `Barbearia Desativada ${emailUnico().slice(0, 12)}`;
    const codigo = await criarBarbearia(nome);
    const { email, acesso } = await contaComAcesso(request);
    const primeira = await entrarComCodigo(request, acesso, codigo);
    expect(primeira.status).toBe(201);
    const barbeariaId = (primeira.corpo as { barbeariaId: string }).barbeariaId;
    await comBancoAdmin(async (c) => {
      await c.query(
        `update vinculo set ativo = false
          where tenant_id = $1 and conta_id = (select id from conta where email = $2)`,
        [barbeariaId, email],
      );
    });

    const repetida = await entrarComCodigo(request, acesso, codigo);

    expect(repetida.status).toBe(409);
    const lista = await request.get(`${API}/v1/vinculos`, { headers: comAcesso(acesso) });
    expect(((await lista.json()) as { itens: unknown[] }).itens).toEqual([]);
  });

  test('404 idêntico para código malformado, inexistente e de barbearia inativa', async ({
    request,
  }) => {
    const codigoInativa = await criarBarbearia(`Barbearia Pausada ${emailUnico().slice(0, 12)}`);
    await comBancoAdmin(async (c) => {
      await c.query('update barbearia set ativa = false where codigo_entrada = $1', [
        codigoInativa,
      ]);
    });
    const respostas = [];
    // Cada tentativa numa conta própria, para o limite não interferir.
    for (const codigo of ['ABC', 'ABCD234O', 'ZZZZ2345', codigoInativa]) {
      const outra = await contaComAcesso(request);
      respostas.push(await entrarComCodigo(request, outra.acesso, codigo));
    }

    for (const r of respostas) {
      expect(r.status).toBe(404);
      expect(r.cabecalhos['content-type']).toContain('application/problem+json');
    }
    const corpos = respostas.map((r) => {
      const c = r.corpo as { title?: unknown; detail?: unknown; status?: unknown };
      return { title: c.title, detail: c.detail, status: c.status };
    });
    expect(new Set(corpos.map((c) => JSON.stringify(c))).size).toBe(1);
  });

  test('400 sem o campo codigo', async ({ request }) => {
    const { acesso } = await contaComAcesso(request);

    const r = await entrarComCodigo(request, acesso, undefined);

    expect(r.status).toBe(400);
  });

  test('429 depois de 5 tentativas sem vínculo, mesmo com código válido, com Retry-After', async ({
    request,
  }) => {
    const codigo = await criarBarbearia(`Barbearia Limite ${emailUnico().slice(0, 12)}`);
    const { acesso } = await contaComAcesso(request);
    for (let i = 0; i < 5; i++) {
      expect((await entrarComCodigo(request, acesso, 'ZZZZ2345')).status).toBe(404);
    }

    const bloqueada = await entrarComCodigo(request, acesso, codigo);

    expect(bloqueada.status).toBe(429);
    expect(bloqueada.cabecalhos['retry-after']).toMatch(/^\d+$/);
  });

  test('sem token é 401', async ({ request }) => {
    const r = await request.post(`${API}/v1/vinculos`, { data: { codigo: 'ABCD2345' } });

    expect(r.status()).toBe(401);
  });
});
