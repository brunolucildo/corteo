import { expect, test, type APIRequestContext } from '@playwright/test';
import { gerarCpf, pontuarCpf } from '../../apps/api/test/cpf-ficticio';
import {
  API,
  comAcesso,
  corpoCadastro,
  criarSessao,
  emailUnico,
  ipUnico,
} from './auxiliar-autenticacao';
import { administradorCli, comBancoAdmin, criarBarbeariaCli } from '../web/auxiliar-barbearias';

// Clientes pela API (spec 0009, fatias 1 a 5). Dados FICTÍCIOS. Barbearia e administrador pelas CLIs (papel
// administrativo, via .env). A conta entra por código (POST /v1/vinculos) e o cadastro nasce pelo evento.
const CABECALHO = 'X-Barbearia';

interface Admin {
  acesso: string;
  barbeariaId: string;
  /** Código de entrada da barbearia do administrador. */
  codigo: string;
}

async function administrador(request: APIRequestContext, rotulo: string): Promise<Admin> {
  const { codigo } = await criarBarbeariaCli(rotulo);
  const { email, barbeariaId } = await administradorCli(request, codigo, `Admin ${rotulo}`);
  const { acesso } = await criarSessao(request, undefined, email);
  return { acesso, barbeariaId, codigo };
}

/** Conta nova que entra pelo código: vínculo de cliente e, pelo evento, o cadastro. Devolve o token. */
async function contaPorCodigo(
  request: APIRequestContext,
  codigo: string,
  nome: string,
): Promise<string> {
  const email = emailUnico();
  const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(cadastro.status()).toBe(201);
  const { acesso } = await criarSessao(request, undefined, email);
  const vinculo = await request.post(`${API}/v1/vinculos`, {
    headers: comAcesso(acesso),
    data: { codigo },
  });
  expect(vinculo.status()).toBe(201);
  return acesso;
}

function cabecalhos(admin: Admin) {
  return { ...comAcesso(admin.acesso), [CABECALHO]: admin.barbeariaId };
}

interface ItemCliente {
  id: string;
  nome: string;
  cpfMascarado: string | null;
  ativo: boolean;
  temConta: boolean;
}

async function listarPorNome(
  request: APIRequestContext,
  admin: Admin,
  nome: string,
): Promise<ItemCliente[]> {
  const r = await request.get(`${API}/v1/clientes?busca=${encodeURIComponent(nome)}&estado=todos`, {
    headers: cabecalhos(admin),
  });
  expect(r.status()).toBe(200);
  return ((await r.json()) as { itens: ItemCliente[] }).itens;
}

/** Id do vínculo da conta, lido da lista de acessos do próprio administrador (pelo nome). */
async function idDoAcesso(request: APIRequestContext, admin: Admin, nome: string): Promise<string> {
  const r = await request.get(`${API}/v1/acessos`, { headers: cabecalhos(admin) });
  expect(r.status()).toBe(200);
  const itens = ((await r.json()) as { itens: { id: string; nome: string }[] }).itens;
  const achado = itens.find((i) => i.nome === nome);
  expect(achado, `vínculo de ${nome} na lista`).toBeDefined();
  return achado!.id;
}

async function mudarPapel(
  request: APIRequestContext,
  admin: Admin,
  vinculoId: string,
  papel: string,
) {
  const r = await request.patch(`${API}/v1/acessos/${vinculoId}`, {
    headers: cabecalhos(admin),
    data: { papel },
  });
  expect(r.status(), `papel ${papel}`).toBe(200);
}

/** Cadastros (e quantos ativos) da conta, lidos pelo papel administrativo. */
async function contarCadastros(contaNome: string): Promise<{ total: number; ativos: number }> {
  return comBancoAdmin(async (cliente) => {
    const r = await cliente.query<{ ativo: boolean }>(
      `select c.ativo from cliente c join conta k on k.id = c.conta_id where k.nome = $1`,
      [contaNome],
    );
    return { total: r.rows.length, ativos: r.rows.filter((linha) => linha.ativo).length };
  });
}

test.describe('API: clientes (spec 0009)', () => {
  test('administrador cria, lista (CPF mascarado) e vê o detalhe completo; no-store', async ({
    request,
  }) => {
    const admin = await administrador(request, 'cria-lista');
    const nome = `Cliente Criado ${emailUnico().slice(4, 16)}`;
    const cpf = gerarCpf();

    const criado = await request.post(`${API}/v1/clientes`, {
      headers: cabecalhos(admin),
      data: {
        nome,
        cpf: pontuarCpf(cpf),
        telefone: '(11) 98888-7777',
        dataNascimento: '1990-05-01',
      },
    });
    expect(criado.status()).toBe(201);
    expect(criado.headers()['cache-control']).toBe('no-store');
    const corpoCriado = (await criado.json()) as Record<string, unknown>;
    expect(corpoCriado).not.toHaveProperty('cpf');
    expect(corpoCriado).not.toHaveProperty('contaId');
    expect(corpoCriado['cpfMascarado']).toBe(`***.***.***-${cpf.slice(-2)}`);

    const itens = await listarPorNome(request, admin, nome);
    expect(itens).toHaveLength(1);
    expect(JSON.stringify(itens)).not.toContain(cpf);
    expect(itens[0]).toMatchObject({ nome, ativo: true, temConta: false });

    const detalhe = await request.get(`${API}/v1/clientes/${itens[0]!.id}`, {
      headers: cabecalhos(admin),
    });
    expect(detalhe.status()).toBe(200);
    expect(detalhe.headers()['cache-control']).toBe('no-store');
    expect(await detalhe.json()).toMatchObject({ cpf, dataNascimento: '1990-05-01' });
  });

  test('conta entra por código e aparece na lista, ligada e sem o contaId nem o e-mail da conta', async ({
    request,
  }) => {
    const admin = await administrador(request, 'entra-codigo');
    const nome = `Conta Por Codigo ${emailUnico().slice(4, 16)}`;
    await contaPorCodigo(request, admin.codigo, nome);

    const itens = await listarPorNome(request, admin, nome);
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ temConta: true, ativo: true });
    const texto = JSON.stringify(itens);
    expect(texto).not.toContain('contaId');
    expect(texto).not.toContain('@exemplo.invalid');
  });

  test('cliente (conta por código) recebe 403 nas rotas de clientes; sem token, 401', async ({
    request,
  }) => {
    const admin = await administrador(request, 'papeis');
    const token = await contaPorCodigo(
      request,
      admin.codigo,
      `Cliente Sem Acesso ${emailUnico().slice(4, 12)}`,
    );
    const negado = await request.get(`${API}/v1/clientes`, {
      headers: { ...comAcesso(token), [CABECALHO]: admin.barbeariaId },
    });
    expect(negado.status()).toBe(403);
    const semToken = await request.get(`${API}/v1/clientes`, {
      headers: { [CABECALHO]: admin.barbeariaId },
    });
    expect(semToken.status()).toBe(401);
  });

  test('cliente → barbeiro → cliente: não duplica nem reativa o cadastro', async ({ request }) => {
    const admin = await administrador(request, 'ida-volta');
    const nome = `Ida Volta ${emailUnico().slice(4, 16)}`;
    await contaPorCodigo(request, admin.codigo, nome);
    expect(await contarCadastros(nome)).toEqual({ total: 1, ativos: 1 });

    const [cadastro] = await listarPorNome(request, admin, nome);
    const desativado = await request.patch(`${API}/v1/clientes/${cadastro!.id}`, {
      headers: cabecalhos(admin),
      data: { ativo: false },
    });
    expect(desativado.status()).toBe(200);

    const vinculo = await idDoAcesso(request, admin, nome);
    await mudarPapel(request, admin, vinculo, 'barbeiro');
    await mudarPapel(request, admin, vinculo, 'cliente');

    expect(await contarCadastros(nome)).toEqual({ total: 1, ativos: 0 });
  });

  test('papel virando cliente sem cadastro: o evento cria o cadastro ativo', async ({
    request,
  }) => {
    const admin = await administrador(request, 'recria');
    const nome = `Recria Cadastro ${emailUnico().slice(4, 16)}`;
    await contaPorCodigo(request, admin.codigo, nome);
    const vinculo = await idDoAcesso(request, admin, nome);
    await mudarPapel(request, admin, vinculo, 'barbeiro');

    // Cenário de evento perdido: sem cadastro. Ao voltar a cliente, o evento recria.
    await comBancoAdmin((c) =>
      c.query('delete from cliente where conta_id = (select id from conta where nome = $1)', [
        nome,
      ]),
    );
    expect(await contarCadastros(nome)).toEqual({ total: 0, ativos: 0 });
    await mudarPapel(request, admin, vinculo, 'cliente');
    expect(await contarCadastros(nome)).toEqual({ total: 1, ativos: 1 });
  });
});
