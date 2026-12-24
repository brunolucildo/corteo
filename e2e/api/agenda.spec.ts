import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import {
  API,
  comAcesso,
  corpoCadastro,
  criarSessao,
  emailUnico,
  ipUnico,
} from './auxiliar-autenticacao';
import { administradorCli } from '../web/auxiliar-barbearias';

// Agenda do administrador pela API (spec 0014). Dados FICTÍCIOS. Cenário como o do E2E de
// agendamentos: barbearia em São Paulo pela CLI, jornada 09–18 e datas relativas a hoje.
const execFileAsync = promisify(execFile);
const CABECALHO = 'X-Barbearia';
const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
  new Date(Date.now() + 2 * 86_400_000),
);
const OFFSET_SAO_PAULO = '-03:00';

interface Ator {
  acesso: string;
  barbeariaId: string;
}

interface ClienteAtor extends Ator {
  clienteId: string;
}

interface Cenario {
  codigo: string;
  admin: Ator;
  corte: string;
  barba: string;
  /** Executa corte e barba. */
  principal: string;
  /** Executa só o corte. */
  outro: string;
}

interface AgendamentoApi {
  id: string;
  inicio: string;
  observacoes?: string | null;
  profissional: { id: string };
  itens: { servicoId: string }[];
}

function cli(nome: string): string {
  return fileURLToPath(new URL(`../../apps/api/dist/cli/${nome}.js`, import.meta.url));
}

function comoAtor(ator: Ator): Record<string, string> {
  return { ...comAcesso(ator.acesso), [CABECALHO]: ator.barbeariaId };
}

/** Horário local de São Paulo no dia fixo, com o offset informado. */
function horario(hora: string, offset = OFFSET_SAO_PAULO): string {
  return `${DIA}T${hora}:00${offset}`;
}

/** Conta nova (cadastro pela API) e acesso dela. */
async function novaConta(
  request: APIRequestContext,
  nome: string,
): Promise<{ email: string; acesso: string }> {
  const email = emailUnico();
  const cadastro = await request.post(`${API}/v1/autenticacao/cadastro`, {
    headers: { 'X-Forwarded-For': ipUnico() },
    data: corpoCadastro(email, { nome }),
  });
  expect(cadastro.status()).toBe(201);
  const { acesso } = await criarSessao(request, undefined, email);
  return { email, acesso };
}

/** Barbearia em São Paulo, administrador, categoria, dois serviços e dois profissionais com jornada. */
async function criarCenario(request: APIRequestContext, rotulo: string): Promise<Cenario> {
  const tag = randomUUID().slice(0, 8);
  const criada = await execFileAsync(
    process.execPath,
    [cli('criar-barbearia'), '--nome', `${rotulo} ${tag}`, '--fuso', 'America/Sao_Paulo'],
    { env: process.env, encoding: 'utf8' },
  );
  const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(
    `${criada.stdout}${criada.stderr}`,
  )?.[1];
  expect(codigo, 'criar-barbearia deve informar o código de entrada').toBeDefined();

  const { email, barbeariaId } = await administradorCli(request, codigo!, `Admin ${rotulo} ${tag}`);
  const { acesso } = await criarSessao(request, undefined, email);
  const admin: Ator = { acesso, barbeariaId };

  const categoria = await request.post(`${API}/v1/categorias-servico`, {
    headers: comoAtor(admin),
    data: { nome: `Cabelo ${tag}` },
  });
  expect(categoria.status()).toBe(201);
  const categoriaId = ((await categoria.json()) as { id: string }).id;

  const servico = async (nome: string, duracaoMinutos: number): Promise<string> => {
    const r = await request.post(`${API}/v1/servicos`, {
      headers: comoAtor(admin),
      data: {
        categoriaId,
        nome,
        precoCentavos: 4500,
        duracaoMinutos,
        tempoAdicionalMinutos: 0,
      },
    });
    expect(r.status()).toBe(201);
    return ((await r.json()) as { id: string }).id;
  };
  const corte = await servico(`Corte ${tag}`, 30);
  const barba = await servico(`Barba ${tag}`, 20);

  const profissional = async (nomeExibicao: string, servicoIds: string[]): Promise<string> => {
    const r = await request.post(`${API}/v1/profissionais`, {
      headers: comoAtor(admin),
      data: { nomeExibicao, servicoIds },
    });
    expect(r.status()).toBe(201);
    const id = ((await r.json()) as { id: string }).id;
    // Jornada das 09:00 às 18:00 em todos os dias da semana (0 = domingo).
    for (let dia = 0; dia <= 6; dia++) {
      const jornada = await request.patch(`${API}/v1/profissionais/${id}/jornada/${dia}`, {
        headers: comoAtor(admin),
        data: { faixas: [{ inicio: '09:00', fim: '18:00' }] },
      });
      expect(jornada.status()).toBe(200);
    }
    return id;
  };
  const principal = await profissional(`Ana ${tag}`, [corte, barba]);
  const outro = await profissional(`Bia ${tag}`, [corte]);

  return { codigo: codigo!, admin, corte, barba, principal, outro };
}

/** Cliente que entra pelo código da barbearia. O id do cadastro sai da lista de clientes do administrador. */
async function clienteDaBarbearia(
  request: APIRequestContext,
  c: Cenario,
  rotulo: string,
): Promise<ClienteAtor> {
  const nome = `Cliente ${rotulo} ${randomUUID().slice(0, 8)}`;
  const { acesso } = await novaConta(request, nome);
  const vinculo = await request.post(`${API}/v1/vinculos`, {
    headers: comAcesso(acesso),
    data: { codigo: c.codigo },
  });
  expect(vinculo.status()).toBe(201);

  const lista = await request.get(
    `${API}/v1/clientes?busca=${encodeURIComponent(nome)}&estado=todos`,
    { headers: comoAtor(c.admin) },
  );
  expect(lista.status()).toBe(200);
  const itens = ((await lista.json()) as { itens: { id: string; nome: string }[] }).itens;
  const clienteId = itens.find((item) => item.nome === nome)?.id;
  expect(clienteId, `cadastro de ${nome} na lista`).toBeDefined();
  return { acesso, barbeariaId: c.admin.barbeariaId, clienteId: clienteId! };
}

/** Conta comum associada ao profissional pelo administrador: vira barbeiro desta barbearia. */
async function barbeiroDo(
  request: APIRequestContext,
  c: Cenario,
  profissionalId: string,
): Promise<Ator> {
  const { email, acesso } = await novaConta(request, `Barbeiro ${randomUUID().slice(0, 8)}`);
  const associado = await request.post(`${API}/v1/profissionais/${profissionalId}/conta`, {
    headers: comoAtor(c.admin),
    data: { email },
  });
  expect(associado.status()).toBe(200);
  return { acesso, barbeariaId: c.admin.barbeariaId };
}

function agendar(
  request: APIRequestContext,
  ator: Ator,
  corpo: Record<string, unknown>,
  extras: Record<string, string> = {},
): Promise<APIResponse> {
  return request.post(`${API}/v1/agendamentos`, {
    headers: { ...comoAtor(ator), ...extras },
    data: corpo,
  });
}

async function criarOk(
  request: APIRequestContext,
  ator: Ator,
  corpo: Record<string, unknown>,
): Promise<AgendamentoApi> {
  const r = await agendar(request, ator, corpo);
  expect(r.status()).toBe(201);
  return (await r.json()) as AgendamentoApi;
}

test.describe('API: agenda do administrador (spec 0014)', () => {
  test('edita, troca de profissional, recusa o conflito e o barbeiro', async ({ request }) => {
    const c = await criarCenario(request, 'Agenda Edicao');
    const cliente = await clienteDaBarbearia(request, c, 'Edicao');
    const pedido = { clienteId: cliente.clienteId, servicoIds: [c.corte] };
    const meu = await criarOk(request, c.admin, {
      ...pedido,
      profissionalId: c.principal,
      inicio: horario('10:00'),
    });
    await criarOk(request, c.admin, {
      ...pedido,
      profissionalId: c.outro,
      inicio: horario('14:00'),
    });
    const editar = (ator: Ator, data: Record<string, unknown>) =>
      request.patch(`${API}/v1/agendamentos/${meu.id}`, { headers: comoAtor(ator), data });

    const barbeiro = await barbeiroDo(request, c, c.principal);
    expect((await editar(barbeiro, { observacoes: 'x' })).status()).toBe(403);
    for (const rota of ['agenda', 'contagem-por-dia', `${meu.id}/profissionais-disponiveis`]) {
      const r = await request.get(`${API}/v1/agendamentos/${rota}`, {
        headers: comoAtor(barbeiro),
      });
      expect(r.status(), rota).toBe(403);
    }
    expect((await editar(c.admin, { profissionalId: 'qualquer' })).status()).toBe(400);

    const disponiveis = await request.get(
      `${API}/v1/agendamentos/${meu.id}/profissionais-disponiveis`,
      { headers: comoAtor(c.admin) },
    );
    expect(((await disponiveis.json()) as { id: string }[]).map((p) => p.id).sort()).toEqual(
      [c.principal, c.outro].sort(),
    );

    const trocado = await editar(c.admin, { profissionalId: c.outro, inicio: horario('11:00') });
    expect(trocado.status()).toBe(200);
    expect(trocado.headers()['cache-control']).toBe('no-store');
    expect((await trocado.json()) as AgendamentoApi).toMatchObject({
      profissional: { id: c.outro },
      inicio: `${DIA}T14:00:00.000Z`,
    });
    expect((await editar(c.admin, { inicio: horario('14:00') })).status()).toBe(409);
    // O outro profissional não executa a barba.
    const semExecutar = await editar(c.admin, { servicoIds: [c.barba] });
    expect(semExecutar.status()).toBe(422);
    expect(await semExecutar.json()).toMatchObject({ erros: [{ campo: 'servicoIds' }] });
  });

  test('isolamento A×B nas rotas novas e no PATCH; cliente é 403 nas rotas do administrador', async ({
    request,
  }) => {
    const a = await criarCenario(request, 'Agenda Isolamento A');
    const clienteA = await clienteDaBarbearia(request, a, 'Isolamento');
    const meu = await criarOk(request, a.admin, {
      clienteId: clienteA.clienteId,
      servicoIds: [a.corte],
      profissionalId: a.principal,
      inicio: horario('10:00'),
    });
    const b = await criarCenario(request, 'Agenda Isolamento B');

    const agendaDeB = await request.get(`${API}/v1/agendamentos/agenda`, {
      headers: comoAtor(b.admin),
    });
    expect(agendaDeB.status()).toBe(200);
    const idsDeB = ((await agendaDeB.json()) as { agendamentos: { id: string }[] }).agendamentos;
    expect(idsDeB.map((x) => x.id)).not.toContain(meu.id);

    const disponiveisDeB = await request.get(
      `${API}/v1/agendamentos/${meu.id}/profissionais-disponiveis`,
      { headers: comoAtor(b.admin) },
    );
    expect(disponiveisDeB.status()).toBe(404);
    const editarDeB = await request.patch(`${API}/v1/agendamentos/${meu.id}`, {
      headers: comoAtor(b.admin),
      data: { observacoes: 'de outra barbearia' },
    });
    expect(editarDeB.status()).toBe(404);

    const comoCliente = comoAtor(clienteA);
    for (const rota of ['agenda', 'contagem-por-dia', `${meu.id}/profissionais-disponiveis`]) {
      const r = await request.get(`${API}/v1/agendamentos/${rota}`, { headers: comoCliente });
      expect(r.status(), rota).toBe(403);
    }
    const editarCliente = await request.patch(`${API}/v1/agendamentos/${meu.id}`, {
      headers: comoCliente,
      data: { observacoes: 'x' },
    });
    expect(editarCliente.status()).toBe(403);
  });

  test('agenda do dia, contagem do mês e aviso do bloqueio sobre agendamento', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Leitura');
    const cliente = await clienteDaBarbearia(request, c, 'Leitura');
    const meu = await criarOk(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });

    const bloqueio = await request.post(`${API}/v1/profissionais/${c.principal}/bloqueios`, {
      headers: comoAtor(c.admin),
      data: { data: DIA, inicio: '09:00', fim: '12:00' },
    });
    expect(bloqueio.status()).toBe(201);
    expect(await bloqueio.json()).toMatchObject({
      agendamentosAfetados: [{ id: meu.id, data: DIA, hora: '10:00' }],
    });

    const agenda = await request.get(`${API}/v1/agendamentos/agenda?data=${DIA}`, {
      headers: comoAtor(c.admin),
    });
    expect(agenda.status()).toBe(200);
    expect(agenda.headers()['cache-control']).toBe('no-store');
    expect(await agenda.json()).toMatchObject({
      fuso: 'America/Sao_Paulo',
      de: DIA,
      ate: DIA,
      agendamentos: [{ id: meu.id }],
      profissionais: [
        {
          id: c.principal,
          dias: [
            {
              faixas: [{ inicio: '09:00', fim: '18:00' }],
              indisponiveis: [{ tipo: 'bloqueio', inicio: '09:00', fim: '12:00' }],
            },
          ],
        },
        { id: c.outro },
      ],
    });

    const contagem = await request.get(
      `${API}/v1/agendamentos/contagem-por-dia?mes=${DIA.slice(0, 7)}`,
      { headers: comoAtor(c.admin) },
    );
    expect(contagem.status()).toBe(200);
    const { dias } = (await contagem.json()) as { dias: { data: string; total: number }[] };
    expect(dias.find((d) => d.data === DIA)?.total).toBe(1);
  });
});
