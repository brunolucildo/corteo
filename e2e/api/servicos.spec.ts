import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  API,
  cadastrar,
  comAcesso,
  criarSessao,
  emailUnico,
  entrar,
  ipUnico,
  SENHA,
} from './auxiliar-autenticacao';
import { administradorCli, criarBarbeariaCli } from '../web/auxiliar-barbearias';

// Catálogo de serviços e categorias pela API (spec 0006, fatia 1). Dados FICTÍCIOS. Barbearias e vínculos
// de administrador pelas CLIs compiladas (papel administrativo, via .env, nunca impresso). A MESMA conta
// é administradora de A e de B, para provar o isolamento pelo X-Barbearia.
const execFileAsync = promisify(execFile);
const CABECALHO = 'X-Barbearia';

function cli(nome: string): string {
  return fileURLToPath(new URL(`../../apps/api/dist/cli/${nome}.js`, import.meta.url));
}

/** Vincula uma conta existente como administradora de outra barbearia (CLI, sem criar conta). */
async function vincularAdministrador(email: string, codigo: string): Promise<string> {
  try {
    const r = await execFileAsync(
      process.execPath,
      [cli('criar-administrador'), '--email', email, '--codigo', codigo],
      { env: process.env, encoding: 'utf8' },
    );
    const id = /Barbearia: ([0-9a-f-]{36})/.exec(`${r.stdout}${r.stderr}`)?.[1];
    expect(id).toBeDefined();
    return id!;
  } catch (erro) {
    const falha = erro as { stdout?: string; stderr?: string };
    throw new Error(`criar-administrador falhou: ${falha.stdout ?? ''}${falha.stderr ?? ''}`, {
      cause: erro,
    });
  }
}

/** Cliente com vínculo ativo na barbearia, pelo código de entrada (POST /v1/vinculos). */
async function clienteNaBarbearia(request: APIRequestContext, codigo: string): Promise<string> {
  const email = emailUnico();
  expect((await cadastrar(request, email)).status()).toBe(201);
  const login = await entrar(request, email, SENHA, ipUnico());
  expect(login.status()).toBe(200);
  const { tokenAcesso } = (await login.json()) as { tokenAcesso: string };
  const vinculo = await request.post(`${API}/v1/vinculos`, {
    headers: comAcesso(tokenAcesso),
    data: { codigo },
  });
  expect(vinculo.status()).toBe(201);
  return tokenAcesso;
}

interface ServicoApi {
  id: string;
  nome: string;
  precoCentavos: number;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
  ativo: boolean;
  categoria: { id: string; nome: string };
}

test.describe('API: serviços e categorias (spec 0006, fatia 1)', () => {
  test('administrador cadastra; cliente lista e consulta; cliente não cria (403); A e B isoladas', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbeariaA = await criarBarbeariaCli(`Servicos Alfa ${tag}`);
    const barbeariaB = await criarBarbeariaCli(`Servicos Beta ${tag}`);
    const nomeAdmin = `Admin Catalogo ${tag}`;

    // Uma conta, administradora de A (com a conta criada pela CLI/API) e de B.
    const { email, barbeariaId: idA } = await administradorCli(
      request,
      barbeariaA.codigo,
      nomeAdmin,
    );
    const idB = await vincularAdministrador(email, barbeariaB.codigo);
    expect(idB).not.toBe(idA);
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, email);
    const acessoCliente = await clienteNaBarbearia(request, barbeariaA.codigo);

    const doAdmin = (barbearia: string) => ({
      ...comAcesso(acessoAdmin),
      [CABECALHO]: barbearia,
    });
    const doCliente = (barbearia: string) => ({
      ...comAcesso(acessoCliente),
      [CABECALHO]: barbearia,
    });

    // Administrador cria categoria e serviço em A.
    const categoria = await request.post(`${API}/v1/categorias-servico`, {
      headers: doAdmin(idA),
      data: { nome: `Cabelo ${tag}` },
    });
    expect(categoria.status()).toBe(201);
    const categoriaId = ((await categoria.json()) as { id: string }).id;

    const nomeServicoA = `Corte ${tag}`;
    const criado = await request.post(`${API}/v1/servicos`, {
      headers: doAdmin(idA),
      data: {
        categoriaId,
        nome: nomeServicoA,
        descricao: 'Corte com máquina e tesoura.',
        precoCentavos: 4500,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 5,
      },
    });
    expect(criado.status()).toBe(201);
    const servicoA = (await criado.json()) as ServicoApi;
    expect(servicoA).toMatchObject({
      nome: nomeServicoA,
      precoCentavos: 4500,
      duracaoMinutos: 30,
      tempoAdicionalMinutos: 5,
      ativo: true,
      categoria: { id: categoriaId, nome: `Cabelo ${tag}` },
    });

    // Cliente de A lista só os ativos e consulta por id, com o preço vigente.
    const lista = await request.get(`${API}/v1/servicos`, { headers: doCliente(idA) });
    expect(lista.status()).toBe(200);
    const itens = ((await lista.json()) as { itens: ServicoApi[] }).itens;
    expect(itens.map((s) => s.id)).toContain(servicoA.id);

    const consulta = await request.get(`${API}/v1/servicos/${servicoA.id}`, {
      headers: doCliente(idA),
    });
    expect(consulta.status()).toBe(200);
    expect(await consulta.json()).toMatchObject({ id: servicoA.id, precoCentavos: 4500 });

    const categorias = await request.get(`${API}/v1/categorias-servico`, {
      headers: doCliente(idA),
    });
    expect(categorias.status()).toBe(200);

    // Cliente não cria serviço nem categoria: 403.
    const clienteCriaServico = await request.post(`${API}/v1/servicos`, {
      headers: doCliente(idA),
      data: {
        categoriaId,
        nome: `Indevido ${tag}`,
        precoCentavos: 100,
        duracaoMinutos: 10,
        tempoAdicionalMinutos: 0,
      },
    });
    expect(clienteCriaServico.status()).toBe(403);
    const clienteCriaCategoria = await request.post(`${API}/v1/categorias-servico`, {
      headers: doCliente(idA),
      data: { nome: `Indevida ${tag}` },
    });
    expect(clienteCriaCategoria.status()).toBe(403);

    // Isolamento A×B: B não vê o serviço de A, e A não vê o de B.
    const servicoB = await request.post(`${API}/v1/servicos`, {
      headers: doAdmin(idB),
      data: {
        categoriaId: '00000000-0000-4000-8000-000000000000',
        nome: `Outro ${tag}`,
        precoCentavos: 100,
        duracaoMinutos: 10,
        tempoAdicionalMinutos: 0,
      },
    });
    // Categoria inexistente em B: 400 no campo categoriaId (a categoria de A não serve em B).
    expect(servicoB.status()).toBe(400);

    const categoriaB = await request.post(`${API}/v1/categorias-servico`, {
      headers: doAdmin(idB),
      data: { nome: `Cabelo B ${tag}` },
    });
    expect(categoriaB.status()).toBe(201);
    const categoriaBId = ((await categoriaB.json()) as { id: string }).id;
    const criadoB = await request.post(`${API}/v1/servicos`, {
      headers: doAdmin(idB),
      data: {
        categoriaId: categoriaBId,
        nome: `Servico de B ${tag}`,
        precoCentavos: 2000,
        duracaoMinutos: 15,
        tempoAdicionalMinutos: 0,
      },
    });
    expect(criadoB.status()).toBe(201);
    const servicoBId = ((await criadoB.json()) as ServicoApi).id;

    const listaB = await request.get(`${API}/v1/servicos`, { headers: doAdmin(idB) });
    const nomesB = ((await listaB.json()) as { itens: ServicoApi[] }).itens.map((s) => s.nome);
    expect(nomesB).toContain(`Servico de B ${tag}`);
    expect(nomesB).not.toContain(nomeServicoA);

    const listaA = await request.get(`${API}/v1/servicos`, { headers: doAdmin(idA) });
    const nomesA = ((await listaA.json()) as { itens: ServicoApi[] }).itens.map((s) => s.nome);
    expect(nomesA).toContain(nomeServicoA);
    expect(nomesA).not.toContain(`Servico de B ${tag}`);

    // O id do serviço de B não é encontrado com o cabeçalho de A.
    const cruzado = await request.get(`${API}/v1/servicos/${servicoBId}`, {
      headers: doAdmin(idA),
    });
    expect(cruzado.status()).toBe(404);
  });
});

test.describe('API: alteração de preço (spec 0006, fatia 2)', () => {
  test('administrador altera o preço (PATCH); o cliente vê o preço novo na consulta; cliente não altera (403)', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbearia = await criarBarbeariaCli(`Preco Alfa ${tag}`);
    const { email, barbeariaId } = await administradorCli(
      request,
      barbearia.codigo,
      `Admin Preco ${tag}`,
    );
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, email);
    const acessoCliente = await clienteNaBarbearia(request, barbearia.codigo);
    const doAdmin = { ...comAcesso(acessoAdmin), [CABECALHO]: barbeariaId };
    const doCliente = { ...comAcesso(acessoCliente), [CABECALHO]: barbeariaId };

    const categoria = await request.post(`${API}/v1/categorias-servico`, {
      headers: doAdmin,
      data: { nome: `Cabelo preco ${tag}` },
    });
    expect(categoria.status()).toBe(201);
    const categoriaId = ((await categoria.json()) as { id: string }).id;
    const criado = await request.post(`${API}/v1/servicos`, {
      headers: doAdmin,
      data: {
        categoriaId,
        nome: `Corte preco ${tag}`,
        precoCentavos: 4500,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
      },
    });
    expect(criado.status()).toBe(201);
    const { id } = (await criado.json()) as ServicoApi;

    const alterado = await request.patch(`${API}/v1/servicos/${id}`, {
      headers: doAdmin,
      data: { precoCentavos: 5200 },
    });
    expect(alterado.status()).toBe(200);
    expect(await alterado.json()).toMatchObject({
      id,
      precoCentavos: 5200,
      nome: `Corte preco ${tag}`,
    });

    const consulta = await request.get(`${API}/v1/servicos/${id}`, { headers: doCliente });
    expect(consulta.status()).toBe(200);
    expect(await consulta.json()).toMatchObject({ id, precoCentavos: 5200 });

    const clienteAltera = await request.patch(`${API}/v1/servicos/${id}`, {
      headers: doCliente,
      data: { precoCentavos: 1 },
    });
    expect(clienteAltera.status()).toBe(403);
    const naoMudou = await request.get(`${API}/v1/servicos/${id}`, { headers: doCliente });
    expect(await naoMudou.json()).toMatchObject({ precoCentavos: 5200 });
  });
});

test.describe('API: desativação (spec 0006, fatia 3)', () => {
  test('serviço desativado some da lista e da consulta do cliente; o administrador o lê; DELETE é 404', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbearia = await criarBarbeariaCli(`Desativa Alfa ${tag}`);
    const { email, barbeariaId } = await administradorCli(
      request,
      barbearia.codigo,
      `Admin Desativa ${tag}`,
    );
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, email);
    const acessoCliente = await clienteNaBarbearia(request, barbearia.codigo);
    const doAdmin = { ...comAcesso(acessoAdmin), [CABECALHO]: barbeariaId };
    const doCliente = { ...comAcesso(acessoCliente), [CABECALHO]: barbeariaId };

    const categoria = await request.post(`${API}/v1/categorias-servico`, {
      headers: doAdmin,
      data: { nome: `Cabelo desativa ${tag}` },
    });
    const categoriaId = ((await categoria.json()) as { id: string }).id;
    const criado = await request.post(`${API}/v1/servicos`, {
      headers: doAdmin,
      data: {
        categoriaId,
        nome: `Corte desativa ${tag}`,
        precoCentavos: 4500,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
      },
    });
    expect(criado.status()).toBe(201);
    const { id } = (await criado.json()) as ServicoApi;

    const antes = await request.get(`${API}/v1/servicos?busca=Corte%20desativa`, {
      headers: doCliente,
    });
    expect(((await antes.json()) as { itens: ServicoApi[] }).itens.map((s) => s.id)).toContain(id);

    const desativado = await request.patch(`${API}/v1/servicos/${id}`, {
      headers: doAdmin,
      data: { ativo: false },
    });
    expect(desativado.status()).toBe(200);
    expect(await desativado.json()).toMatchObject({ id, ativo: false });

    const lista = await request.get(`${API}/v1/servicos?busca=Corte%20desativa`, {
      headers: doCliente,
    });
    expect(((await lista.json()) as { itens: ServicoApi[] }).itens.map((s) => s.id)).not.toContain(
      id,
    );

    const consultaCliente = await request.get(`${API}/v1/servicos/${id}`, { headers: doCliente });
    expect(consultaCliente.status()).toBe(404);

    const consultaAdmin = await request.get(`${API}/v1/servicos/${id}`, { headers: doAdmin });
    expect(consultaAdmin.status()).toBe(200);
    expect(await consultaAdmin.json()).toMatchObject({ id, ativo: false });

    const apagado = await request.delete(`${API}/v1/servicos/${id}`, { headers: doAdmin });
    expect(apagado.status()).toBe(404);
    const apagadaCategoria = await request.delete(`${API}/v1/categorias-servico/${categoriaId}`, {
      headers: doAdmin,
    });
    expect(apagadaCategoria.status()).toBe(404);
    expect((await request.get(`${API}/v1/servicos/${id}`, { headers: doAdmin })).status()).toBe(
      200,
    );
  });
});
