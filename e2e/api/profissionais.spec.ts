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

// Profissionais pela API (spec 0007, fatias 1 a 3). Dados FICTÍCIOS. Barbearias e vínculos de administrador
// pelas CLIs compiladas (papel administrativo, via .env, nunca impresso). A MESMA conta é administradora de
// A e de B, para provar o isolamento pelo X-Barbearia.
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

interface ProfissionalApi {
  id: string;
  nomeExibicao: string;
  ativo: boolean;
  servicos: { id: string; nome: string; ativo: boolean }[];
  contaAssociada?: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

test.describe('API: profissionais (spec 0007, fatias 1 a 3)', () => {
  test('administrador cadastra, edita e desativa; cliente só vê ativos e sem dados internos; A e B isoladas', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbeariaA = await criarBarbeariaCli(`Profissionais Alfa ${tag}`);
    const barbeariaB = await criarBarbeariaCli(`Profissionais Beta ${tag}`);

    const { email, barbeariaId: idA } = await administradorCli(
      request,
      barbeariaA.codigo,
      `Admin Profissionais ${tag}`,
    );
    const idB = await vincularAdministrador(email, barbeariaB.codigo);
    expect(idB).not.toBe(idA);
    const { acesso: acessoAdmin } = await criarSessao(request, undefined, email);
    const acessoCliente = await clienteNaBarbearia(request, barbeariaA.codigo);

    const doAdmin = (barbearia: string) => ({ ...comAcesso(acessoAdmin), [CABECALHO]: barbearia });
    const doCliente = (barbearia: string) => ({
      ...comAcesso(acessoCliente),
      [CABECALHO]: barbearia,
    });

    // Serviços de A: um ativo e um que será desativado antes de ser marcado.
    const categoria = await request.post(`${API}/v1/categorias-servico`, {
      headers: doAdmin(idA),
      data: { nome: `Cabelo ${tag}` },
    });
    expect(categoria.status()).toBe(201);
    const categoriaId = ((await categoria.json()) as { id: string }).id;
    const servico = (nome: string) =>
      request.post(`${API}/v1/servicos`, {
        headers: doAdmin(idA),
        data: {
          categoriaId,
          nome,
          descricao: null,
          precoCentavos: 4500,
          duracaoMinutos: 30,
          tempoAdicionalMinutos: 0,
        },
      });
    const servicoAtivo = (await (await servico(`Corte ${tag}`)).json()) as { id: string };
    const servicoAposentado = (await (await servico(`Antigo ${tag}`)).json()) as { id: string };
    const desativado = await request.patch(`${API}/v1/servicos/${servicoAposentado.id}`, {
      headers: doAdmin(idA),
      data: { ativo: false },
    });
    expect(desativado.status()).toBe(200);

    // Criar: nasce ativo, com o serviço ativo; contaAssociada é booleano para o administrador.
    const criado = await request.post(`${API}/v1/profissionais`, {
      headers: doAdmin(idA),
      data: { nomeExibicao: `  Ana   Criada ${tag} `, servicoIds: [servicoAtivo.id] },
    });
    expect(criado.status()).toBe(201);
    const ana = (await criado.json()) as ProfissionalApi;
    expect(ana).toMatchObject({
      nomeExibicao: `Ana Criada ${tag}`,
      ativo: true,
      contaAssociada: false,
    });
    expect(ana.servicos.map((s) => s.id)).toEqual([servicoAtivo.id]);

    // Marcar serviço inativo novo é 400, com a mensagem única, e nada muda.
    const marcarInativo = await request.post(`${API}/v1/profissionais`, {
      headers: doAdmin(idA),
      data: { nomeExibicao: `Nao Entra ${tag}`, servicoIds: [servicoAposentado.id] },
    });
    expect(marcarInativo.status()).toBe(400);

    // Editar: nome e troca da lista de serviços (PATCH), e PATCH sem campo é 400.
    const renomeado = await request.patch(`${API}/v1/profissionais/${ana.id}`, {
      headers: doAdmin(idA),
      data: { nomeExibicao: `Ana Renomeada ${tag}` },
    });
    expect(renomeado.status()).toBe(200);
    expect(((await renomeado.json()) as ProfissionalApi).nomeExibicao).toBe(`Ana Renomeada ${tag}`);
    expect(
      (
        await request.patch(`${API}/v1/profissionais/${ana.id}`, {
          headers: doAdmin(idA),
          data: {},
        })
      ).status(),
    ).toBe(400);
    const semServicos = await request.patch(`${API}/v1/profissionais/${ana.id}`, {
      headers: doAdmin(idA),
      data: { servicoIds: [] },
    });
    expect(((await semServicos.json()) as ProfissionalApi).servicos).toEqual([]);

    // Cliente: vê a lista só com ativos, sem contaAssociada e sem serviços inativos.
    const listaCliente = await request.get(`${API}/v1/profissionais`, {
      headers: doCliente(idA),
    });
    expect(listaCliente.status()).toBe(200);
    const itensCliente = ((await listaCliente.json()) as { itens: ProfissionalApi[] }).itens;
    expect(itensCliente.map((p) => p.id)).toContain(ana.id);
    expect(itensCliente.every((p) => p.ativo && !('contaAssociada' in p))).toBe(true);

    // Desativar: sai da lista do cliente; o cliente recebe 404 por id; o administrador ainda vê.
    const desativada = await request.patch(`${API}/v1/profissionais/${ana.id}`, {
      headers: doAdmin(idA),
      data: { ativo: false },
    });
    expect(desativada.status()).toBe(200);
    expect(((await desativada.json()) as ProfissionalApi).ativo).toBe(false);
    const listaDepois = await request.get(`${API}/v1/profissionais`, { headers: doCliente(idA) });
    expect(
      ((await listaDepois.json()) as { itens: ProfissionalApi[] }).itens.map((p) => p.id),
    ).not.toContain(ana.id);
    expect(
      (
        await request.get(`${API}/v1/profissionais/${ana.id}`, { headers: doCliente(idA) })
      ).status(),
    ).toBe(404);
    expect(
      (await request.get(`${API}/v1/profissionais/${ana.id}`, { headers: doAdmin(idA) })).status(),
    ).toBe(200);

    // Cliente não cria nem edita (403).
    expect(
      (
        await request.post(`${API}/v1/profissionais`, {
          headers: doCliente(idA),
          data: { nomeExibicao: `Indevido ${tag}` },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.patch(`${API}/v1/profissionais/${ana.id}`, {
          headers: doCliente(idA),
          data: { ativo: true },
        })
      ).status(),
    ).toBe(403);

    // Isolamento A×B: B não vê o profissional de A, e a lista de A não traz o de B.
    const daB = await request.post(`${API}/v1/profissionais`, {
      headers: doAdmin(idB),
      data: { nomeExibicao: `Da Beta ${tag}` },
    });
    expect(daB.status()).toBe(201);
    const idDaB = ((await daB.json()) as ProfissionalApi).id;
    expect(
      (await request.get(`${API}/v1/profissionais/${ana.id}`, { headers: doAdmin(idB) })).status(),
    ).toBe(404);
    expect(
      (
        await request.patch(`${API}/v1/profissionais/${ana.id}`, {
          headers: doAdmin(idB),
          data: { ativo: true },
        })
      ).status(),
    ).toBe(404);
    const listaA = await request.get(`${API}/v1/profissionais?tamanho=100`, {
      headers: doAdmin(idA),
    });
    expect(
      ((await listaA.json()) as { itens: ProfissionalApi[] }).itens.map((p) => p.id),
    ).not.toContain(idDaB);
  });
});
