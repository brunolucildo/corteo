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

// Barbearia e administrador pelas CLIs compiladas (papel administrativo, via DATABASE_ADMIN_URL do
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

async function criarBarbearia(): Promise<string> {
  const nome = `Barbearia Auditoria ${emailUnico().slice(0, 12)}`;
  const r = await rodarCli('criar-barbearia', ['--nome', nome, '--fuso', 'UTC']);
  expect(r.codigo, 'criar-barbearia deve sair com 0').toBe(0);
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
  expect(codigo).toBeDefined();
  return codigo!;
}

/** Cadastra a conta com nome próprio e a torna administradora pela CLI. */
async function administrador(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<{ email: string; acesso: string; barbeariaId: string }> {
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
  return { email, acesso, barbeariaId: barbeariaId! };
}

test.describe('API: auditoria de acesso (GET /v1/acessos/auditoria)', () => {
  test('cliente recebe 403; o administrador vê a criação do vínculo e a troca de papel, da mais nova para a mais antiga', async ({
    request,
  }) => {
    const codigo = await criarBarbearia();
    const tag = emailUnico().slice(0, 10);
    const nomeAdmin = `Admin Auditoria ${tag}`;
    const nomeCliente = `Cliente Auditoria ${tag}`;
    const admin = await administrador(request, codigo, nomeAdmin);
    const barbeariaId = admin.barbeariaId;

    // Cliente: entra pelo código (201) e não gerencia.
    const emailCliente = emailUnico();
    expect(
      (
        await request.post(`${API}/v1/autenticacao/cadastro`, {
          headers: { 'X-Forwarded-For': ipUnico() },
          data: corpoCadastro(emailCliente, { nome: nomeCliente }),
        })
      ).status(),
    ).toBe(201);
    const { acesso: acessoCliente } = await criarSessao(request, undefined, emailCliente);
    const entrada = await request.post(`${API}/v1/vinculos`, {
      headers: comAcesso(acessoCliente),
      data: { codigo },
    });
    expect(entrada.status()).toBe(201);

    const auditoriaCliente = await request.get(`${API}/v1/acessos/auditoria`, {
      headers: { ...comAcesso(acessoCliente), [CABECALHO]: barbeariaId },
    });
    expect(auditoriaCliente.status()).toBe(403);

    // Administrador promove o cliente a barbeiro: a troca entra na auditoria.
    const lista = await request.get(`${API}/v1/acessos`, {
      headers: { ...comAcesso(admin.acesso), [CABECALHO]: barbeariaId },
    });
    const itens = ((await lista.json()) as { itens: { id: string; nome: string }[] }).itens;
    const vinculoCliente = itens.find((i) => i.nome === nomeCliente)!.id;
    const troca = await request.patch(`${API}/v1/acessos/${vinculoCliente}`, {
      headers: { ...comAcesso(admin.acesso), [CABECALHO]: barbeariaId },
      data: { papel: 'barbeiro' },
    });
    expect(troca.status()).toBe(200);

    const auditoria = await request.get(`${API}/v1/acessos/auditoria`, {
      headers: { ...comAcesso(admin.acesso), [CABECALHO]: barbeariaId },
    });
    expect(auditoria.status()).toBe(200);
    expect(auditoria.headers()['cache-control']).toBe('no-store');
    const corpo = (await auditoria.json()) as {
      itens: {
        acao: string;
        alvoId: string;
        atorTipo: string;
        detalhes: Record<string, string> | null;
      }[];
      total: number;
    };
    // Mais nova primeiro: a troca de papel vem antes da criação do vínculo do cliente.
    expect(corpo.itens[0]).toMatchObject({
      acao: 'vinculo.papel_alterado',
      alvoId: vinculoCliente,
      atorTipo: 'conta',
      detalhes: { papelAnterior: 'cliente', papelNovo: 'barbeiro' },
    });
    expect(corpo.itens.map((i) => i.acao)).toEqual(expect.arrayContaining(['vinculo.criado']));
    expect(corpo.total).toBeGreaterThanOrEqual(2);
    // Nenhum e-mail na auditoria.
    expect(JSON.stringify(corpo)).not.toContain(emailCliente);
    expect(JSON.stringify(corpo)).not.toContain(admin.email);

    // Paginação: uma linha por página, mesmo total.
    const pagina = await request.get(`${API}/v1/acessos/auditoria?pagina=1&tamanho=1`, {
      headers: { ...comAcesso(admin.acesso), [CABECALHO]: barbeariaId },
    });
    const paginaCorpo = (await pagina.json()) as {
      itens: unknown[];
      total: number;
      tamanho: number;
    };
    expect(paginaCorpo.itens).toHaveLength(1);
    expect(paginaCorpo.tamanho).toBe(1);
    expect(paginaCorpo.total).toBe(corpo.total);
  });
});
