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

// Horários do profissional pela API (spec 0008, fatia 1 a 5). Dados FICTÍCIOS. Barbearias e vínculos de
// administrador pelas CLIs compiladas (papel administrativo, via .env, nunca impresso). A MESMA conta é
// administradora de A e de B, para provar o isolamento pelo X-Barbearia.
const execFileAsync = promisify(execFile);
const CABECALHO = 'X-Barbearia';
const MOTIVO_FICTICIO = 'Consulta fictícia sensível';

function cli(nome: string): string {
  return fileURLToPath(new URL(`../../apps/api/dist/cli/${nome}.js`, import.meta.url));
}

/** Vincula uma conta existente como administradora de outra barbearia (CLI, sem criar conta). */
async function vincularAdministrador(email: string, codigo: string): Promise<string> {
  const r = await execFileAsync(
    process.execPath,
    [cli('criar-administrador'), '--email', email, '--codigo', codigo],
    { env: process.env, encoding: 'utf8' },
  );
  const id = /Barbearia: ([0-9a-f-]{36})/.exec(`${r.stdout}${r.stderr}`)?.[1];
  expect(id).toBeDefined();
  return id!;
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

test.describe('API: horários do profissional (spec 0008)', () => {
  test('administrador configura jornada e bloqueio; cliente consulta 200 e grava 403; A e B isoladas', async ({
    request,
  }) => {
    const tag = emailUnico().slice(0, 8);
    const barbeariaA = await criarBarbeariaCli(`Horarios Alfa ${tag}`);
    const barbeariaB = await criarBarbeariaCli(`Horarios Beta ${tag}`);

    const { email, barbeariaId: idA } = await administradorCli(
      request,
      barbeariaA.codigo,
      `Admin Horarios ${tag}`,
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

    const criado = await request.post(`${API}/v1/profissionais`, {
      headers: doAdmin(idA),
      data: { nomeExibicao: `Ana Horarios ${tag}` },
    });
    expect(criado.status()).toBe(201);
    const { id: profissionalId } = (await criado.json()) as { id: string };
    const jornada = `${API}/v1/profissionais/${profissionalId}/jornada`;

    // Sem token: 401 em todas as rotas de horários (leitura).
    const semToken = await request.get(jornada, { headers: { [CABECALHO]: idA } });
    expect(semToken.status()).toBe(401);

    // Administrador configura segunda-feira: uma faixa 09:00-18:00 com intervalo 12:00-13:00.
    const gravada = await request.patch(`${jornada}/1`, {
      headers: doAdmin(idA),
      data: {
        faixas: [{ inicio: '09:00', fim: '18:00' }],
        intervalos: [{ inicio: '12:00', fim: '13:00' }],
      },
    });
    expect(gravada.status()).toBe(200);
    expect(gravada.headers()['cache-control']).toBe('no-store');

    // Intervalo fora da jornada é 400 e não muda o dia.
    const foraDaJornada = await request.patch(`${jornada}/1`, {
      headers: doAdmin(idA),
      data: { intervalos: [{ inicio: '19:00', fim: '20:00' }] },
    });
    expect(foraDaJornada.status()).toBe(400);

    const lida = await request.get(jornada, { headers: doAdmin(idA) });
    expect(lida.status()).toBe(200);
    const { dias } = (await lida.json()) as {
      dias: { diaSemana: number; faixas: unknown[]; intervalos: unknown[] }[];
    };
    expect(dias).toHaveLength(7);
    expect(dias[1]).toMatchObject({
      diaSemana: 1,
      faixas: [{ inicio: '09:00', fim: '18:00' }],
      intervalos: [{ inicio: '12:00', fim: '13:00' }],
    });

    // Bloqueio de 15:00 a 16:00 na segunda 2027-01-11 (fuso da barbearia: UTC).
    const bloqueio = await request.post(`${API}/v1/profissionais/${profissionalId}/bloqueios`, {
      headers: doAdmin(idA),
      data: { data: '2027-01-11', inicio: '15:00', fim: '16:00', motivo: MOTIVO_FICTICIO },
    });
    expect(bloqueio.status()).toBe(201);

    // Cliente consulta 200, sem motivo; janelas já descontam intervalo e bloqueio.
    const consulta = await request.get(
      `${API}/v1/profissionais/${profissionalId}/disponibilidade-configurada?data=2027-01-11&dias=1`,
      { headers: doCliente(idA) },
    );
    expect(consulta.status()).toBe(200);
    const corpoConsulta = await consulta.text();
    expect(corpoConsulta).not.toContain(MOTIVO_FICTICIO);
    const disponibilidade = JSON.parse(corpoConsulta) as {
      fuso: string;
      dias: { data: string; janelas: { inicio: string; fim: string; inicioEm: string }[] }[];
    };
    expect(disponibilidade.fuso).toBe('UTC');
    expect(disponibilidade.dias[0]!.janelas.map((j) => [j.inicio, j.fim])).toEqual([
      ['09:00', '12:00'],
      ['13:00', '15:00'],
      ['16:00', '18:00'],
    ]);
    expect(disponibilidade.dias[0]!.janelas[0]!.inicioEm).toBe('2027-01-11T09:00:00.000Z');

    // Cliente não grava nem lê a jornada: 403.
    expect(
      (
        await request.patch(`${jornada}/1`, {
          headers: doCliente(idA),
          data: { faixas: [] },
        })
      ).status(),
    ).toBe(403);
    expect((await request.get(jornada, { headers: doCliente(idA) })).status()).toBe(403);
    expect(
      (
        await request.post(`${API}/v1/profissionais/${profissionalId}/bloqueios`, {
          headers: doCliente(idA),
          data: { data: '2027-01-11', inicio: '09:00', fim: '10:00' },
        })
      ).status(),
    ).toBe(403);

    // A e B isoladas: o profissional de A não existe em B (404), e cliente sem vínculo em B é 403.
    expect((await request.get(jornada, { headers: doAdmin(idB) })).status()).toBe(404);
    expect(
      (
        await request.get(
          `${API}/v1/profissionais/${profissionalId}/disponibilidade-configurada?data=2027-01-11`,
          { headers: doAdmin(idB) },
        )
      ).status(),
    ).toBe(404);
    expect((await request.get(jornada, { headers: doCliente(idB) })).status()).toBe(403);
  });
});
