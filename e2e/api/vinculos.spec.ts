import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { API, cadastrar, comAcesso, criarSessao, emailUnico } from './auxiliar-autenticacao';

// Barbearias e vínculos de administrador são criados pelas CLIs compiladas (papel administrativo, via
// DATABASE_ADMIN_URL do .env, nunca impresso). Desativar barbearia/vínculo é preparação de cenário pelo
// mesmo papel administrativo, já que não há CLI para isso. Dados FICTÍCIOS.
const execFileAsync = promisify(execFile);

interface ClienteSql {
  connect(): Promise<void>;
  query(texto: string, valores?: unknown[]): Promise<unknown>;
  end(): Promise<void>;
}

// `pg` é dependência de apps/api (não da raiz): carregado de lá, só para a preparação do cenário.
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

/** Cria a barbearia pela CLI (nome único por teste) e devolve nome e código de entrada. */
async function criarBarbearia(nome: string): Promise<{ nome: string; codigo: string }> {
  const criada = await rodarCli('criar-barbearia', ['--nome', nome, '--fuso', 'UTC']);
  expect(criada.codigo, 'criar-barbearia deve sair com 0').toBe(0);
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(criada.saida)?.[1];
  expect(codigo).toBeDefined();
  return { nome, codigo: codigo! };
}

/** Vincula a conta como administradora pela CLI e devolve o id da barbearia. */
async function vincularAdministrador(email: string, codigo: string): Promise<string> {
  const r = await rodarCli('criar-administrador', ['--email', email, '--codigo', codigo]);
  expect(r.codigo, 'criar-administrador deve sair com 0').toBe(0);
  const id = /Barbearia: ([0-9a-f-]{36})/.exec(r.saida)?.[1];
  expect(id).toBeDefined();
  return id!;
}

/** Preparação do cenário: pelo papel administrativo, sem nenhum caminho novo da API. */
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

async function listar(
  request: APIRequestContext,
  acesso: string,
): Promise<{ status: number; corpo: unknown; cache: string | undefined }> {
  const r = await request.get(`${API}/v1/vinculos`, { headers: comAcesso(acesso) });
  const corpo = r.status() === 200 ? await r.json() : undefined;
  return { status: r.status(), corpo, cache: r.headers()['cache-control'] };
}

test.describe('API: GET /v1/vinculos (R13)', () => {
  test('lista só os vínculos ativos de barbearias ativas da própria conta', async ({ request }) => {
    const tag = emailUnico().slice(0, 12);
    const xis = await criarBarbearia(`Barbearia Xis ${tag}`);
    const ipsilon = await criarBarbearia(`Barbearia Ipsilon ${tag}`);
    const dubliu = await criarBarbearia(`Barbearia Dubliu ${tag}`);
    const zeta = await criarBarbearia(`Barbearia Zeta ${tag}`);

    const emailA = emailUnico();
    const emailB = emailUnico();
    const emailC = emailUnico();
    for (const e of [emailA, emailB, emailC]) {
      expect((await cadastrar(request, e)).status()).toBe(201);
    }

    // A: administradora em X e em Y (ativos) e em W, que será desativado.
    const idX = await vincularAdministrador(emailA, xis.codigo);
    const idY = await vincularAdministrador(emailA, ipsilon.codigo);
    const idW = await vincularAdministrador(emailA, dubliu.codigo);
    // B: administradora em Z (que será desativada) e no mesmo X de A.
    const idZ = await vincularAdministrador(emailB, zeta.codigo);
    const idXdeB = await vincularAdministrador(emailB, xis.codigo);
    expect(idXdeB).toBe(idX);
    // C: não tem vínculo nenhum.

    await comBancoAdmin(async (cliente) => {
      await cliente.query('update vinculo set ativo = false where tenant_id = $1', [idW]);
      await cliente.query('update barbearia set ativa = false where id = $1', [idZ]);
    });

    const acessoA = (await criarSessao(request, undefined, emailA)).acesso;
    const acessoB = (await criarSessao(request, undefined, emailB)).acesso;
    const acessoC = (await criarSessao(request, undefined, emailC)).acesso;

    // A: 2 itens (X e Y), sem W (vínculo inativo) e sem barbearia de outra conta.
    const doA = await listar(request, acessoA);
    expect(doA.status).toBe(200);
    expect(doA.cache).toBe('no-store');
    const itensA = (
      doA.corpo as { itens: { barbeariaId: string; barbeariaNome: string; papel: string }[] }
    ).itens;
    expect(itensA).toHaveLength(2);
    expect(itensA).toEqual(
      expect.arrayContaining([
        { barbeariaId: idX, barbeariaNome: xis.nome, papel: 'administrador' },
        { barbeariaId: idY, barbeariaNome: ipsilon.nome, papel: 'administrador' },
      ]),
    );
    const idsA = itensA.map((i) => i.barbeariaId);
    expect(idsA).not.toContain(idW);
    expect(idsA).not.toContain(idZ);
    // Lista de vínculos não traz o e-mail da própria conta.
    expect(JSON.stringify(doA.corpo)).not.toContain(emailA);

    // B: só X; Z está inativa e some.
    const doB = await listar(request, acessoB);
    expect(doB.status).toBe(200);
    const itensB = (doB.corpo as { itens: { barbeariaId: string }[] }).itens;
    expect(itensB.map((i) => i.barbeariaId)).toEqual([idX]);
    expect(itensB.map((i) => i.barbeariaId)).not.toContain(idZ);
    expect(itensB.map((i) => i.barbeariaId)).not.toContain(idY);

    // C: sem vínculo, lista vazia (e não erro).
    const doC = await listar(request, acessoC);
    expect(doC.status).toBe(200);
    expect(doC.corpo).toEqual({ itens: [] });
  });

  test('sem token é 401', async ({ request }) => {
    const r = await request.get(`${API}/v1/vinculos`);

    expect(r.status()).toBe(401);
  });
});
