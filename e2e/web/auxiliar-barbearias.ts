import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { expect, type APIRequestContext } from '@playwright/test';
import { API, corpoCadastro, emailUnico, ipUnico } from '../api/auxiliar-autenticacao';

// Preparação dos cenários de barbearias pelas CLIs compiladas (papel administrativo, via
// DATABASE_ADMIN_URL do .env, nunca impresso) e, quando preciso, pelo papel administrativo direto.
// Dados FICTÍCIOS. Nomes únicos por teste.
const execFileAsync = promisify(execFile);

interface ClienteSql {
  connect(): Promise<void>;
  query<Linha = { id: string }>(texto: string, valores?: unknown[]): Promise<{ rows: Linha[] }>;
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

/** Cria a barbearia pela CLI com nome único. Devolve o nome e o código de entrada. */
export async function criarBarbeariaCli(
  rotulo: string,
  fuso = 'UTC',
): Promise<{ nome: string; codigo: string }> {
  const nome = `${rotulo} ${emailUnico().slice(0, 10)}`;
  const r = await rodarCli('criar-barbearia', ['--nome', nome, '--fuso', fuso]);
  expect(r.codigo, 'criar-barbearia deve sair com 0').toBe(0);
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
  expect(codigo).toBeDefined();
  return { nome, codigo: codigo! };
}

/** Cadastra a conta pela API com nome próprio e a torna administradora da barbearia pela CLI. */
export async function administradorCli(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<{ email: string; barbeariaId: string }> {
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
  return { email, barbeariaId: barbeariaId! };
}

/** Preparação do cenário pelo papel administrativo (não há CLI para isso). */
export async function comBancoAdmin<T>(executar: (cliente: ClienteSql) => Promise<T>): Promise<T> {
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

/** Acrescenta `quantidade` clientes ativos à barbearia (para testar a paginação). */
export async function acrescentarClientes(
  barbeariaId: string,
  quantidade: number,
  tag: string,
): Promise<void> {
  await comBancoAdmin(async (cliente) => {
    await cliente.query(
      `with novas as (
         insert into conta (nome, email, senha_hash, criada_em)
         select 'Cliente ' || g || ' ' || $2, 'pag.' || g || '.' || $2 || '@exemplo.invalid', '$argon2id$ficticio', now()
           from generate_series(1, $3) g
         returning id)
       insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       select $1, id, 'cliente', true, now(), now() from novas`,
      [barbeariaId, tag, quantidade],
    );
  });
}
