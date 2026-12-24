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

// Agendamentos pela API (spec 0011, núcleo). Dados FICTÍCIOS. Barbearia (fuso America/Sao_Paulo) pela CLI
// compilada (papel administrativo, via .env, nunca impresso); o administrador vem de administradorCli. Clientes
// entram por código (POST /v1/vinculos) e o cadastro nasce pelo evento. O barbeiro é uma conta comum associada
// pelo administrador ao profissional. Datas relativas a hoje: o E2E usa o relógio real (exceto no
// caso de data passada, que é fixa e antiga).
const execFileAsync = promisify(execFile);
const CABECALHO = 'X-Barbearia';
/**
 * Dois dias à frente (a jornada do cenário cobre a semana inteira), no fuso de São Paulo: dentro da
 * janela do cliente (1 h a 7 dias) a qualquer hora em que o teste rode.
 */
const DIA = diaEmSaoPaulo(2);
const DIA_SEGUINTE = diaEmSaoPaulo(3);

function diaEmSaoPaulo(daquiADias: number): string {
  const instante = new Date(Date.now() + daquiADias * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(instante);
}
const OFFSET_SAO_PAULO = '-03:00';
const MENSAGEM_CONFLITO = 'Este horário não está mais disponível.';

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

interface ItemApi {
  servicoId: string;
  nome: string;
  precoCentavos: number;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
}

interface AgendamentoApi {
  id: string;
  inicio: string;
  fim: string;
  status: string;
  origem: string;
  cliente: { id?: string; nome: string };
  profissional: { id: string; nome: string };
  itens: ItemApi[];
  criadoEm: string;
  atualizadoEm: string;
  observacoes?: string | null;
  motivoCancelamento?: string | null;
  historico?: {
    statusAnterior: string | null;
    statusNovo: string;
    ocorridoEm: string;
    atorContaId?: string;
    atorPapel?: string;
  }[];
}

interface ListaApi {
  itens: AgendamentoApi[];
  pagina: number;
  tamanho: number;
  total: number;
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

function cancelar(
  request: APIRequestContext,
  ator: Ator,
  id: string,
  corpo: Record<string, unknown> = {},
): Promise<APIResponse> {
  return request.post(`${API}/v1/agendamentos/${id}/cancelar`, {
    headers: comoAtor(ator),
    data: corpo,
  });
}

function listar(request: APIRequestContext, ator: Ator, consulta = ''): Promise<APIResponse> {
  return request.get(`${API}/v1/agendamentos${consulta}`, { headers: comoAtor(ator) });
}

async function lerLista(r: APIResponse): Promise<ListaApi> {
  expect(r.status()).toBe(200);
  expect(r.headers()['cache-control']).toBe('no-store');
  return (await r.json()) as ListaApi;
}

function detalhe(request: APIRequestContext, ator: Ator, id: string): Promise<APIResponse> {
  return request.get(`${API}/v1/agendamentos/${id}`, { headers: comoAtor(ator) });
}

/** Cenário com três agendamentos no mesmo dia: a1 (principal, cliente A), b1 (outro, cliente B) e
 * c1 (outro, agendado pelo próprio cliente A). */
async function cenarioComTresAgendamentos(request: APIRequestContext, rotulo: string) {
  const c = await criarCenario(request, rotulo);
  const ana = await clienteDaBarbearia(request, c, 'Ana');
  const bruno = await clienteDaBarbearia(request, c, 'Bruno');
  const barbeiro = await barbeiroDo(request, c, c.principal);
  const a1 = await criarOk(request, c.admin, {
    clienteId: ana.clienteId,
    profissionalId: c.principal,
    servicoIds: [c.corte],
    inicio: horario('10:00'),
  });
  const b1 = await criarOk(request, c.admin, {
    clienteId: bruno.clienteId,
    profissionalId: c.outro,
    servicoIds: [c.corte],
    inicio: horario('11:00'),
  });
  const c1 = await criarOk(request, ana, {
    profissionalId: c.outro,
    servicoIds: [c.corte],
    inicio: horario('12:00'),
  });
  return { c, ana, bruno, barbeiro, a1, b1, c1 };
}

test.describe('API: agendamentos (spec 0011)', () => {
  test('administrador agenda para um cliente: 201 com detalhe, resposta em UTC e no-store', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Admin');
    const cliente = await clienteDaBarbearia(request, c, 'Agenda');

    const criado = await agendar(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });

    expect(criado.status()).toBe(201);
    expect(criado.headers()['cache-control']).toBe('no-store');
    const corpo = (await criado.json()) as AgendamentoApi;
    expect(corpo).toMatchObject({
      status: 'agendado',
      origem: 'administrador',
      inicio: `${DIA}T13:00:00.000Z`,
      fim: `${DIA}T13:30:00.000Z`,
      cliente: { id: cliente.clienteId },
      observacoes: null,
    });
    expect(corpo.itens).toEqual([
      expect.objectContaining({ servicoId: c.corte, duracaoMinutos: 30 }),
    ]);
    expect(corpo.historico).toHaveLength(1);
    expect(corpo.historico![0]).toMatchObject({ statusAnterior: null, statusNovo: 'agendado' });
  });

  test('cliente agenda para si sem clienteId; clienteId de outro é 403; barbeiro é 403', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Papeis');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const bruno = await clienteDaBarbearia(request, c, 'Bruno');
    const barbeiro = await barbeiroDo(request, c, c.principal);

    const proprio = await agendar(request, ana, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    expect(proprio.status()).toBe(201);
    const corpo = (await proprio.json()) as AgendamentoApi;
    expect(corpo.origem).toBe('cliente');
    expect(corpo.cliente).not.toHaveProperty('id');

    const deOutro = await agendar(request, ana, {
      clienteId: bruno.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('11:00'),
    });
    expect(deOutro.status()).toBe(403);

    const doBarbeiro = await agendar(request, barbeiro, {
      clienteId: ana.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('12:00'),
    });
    expect(doBarbeiro.status()).toBe(403);
  });

  test('fuso: -03:00 e Z são o mesmo instante, com a resposta em UTC', async ({ request }) => {
    const c = await criarCenario(request, 'Agenda Fuso');
    const cliente = await clienteDaBarbearia(request, c, 'Fuso');

    const comOffset = await criarOk(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('14:00'),
    });
    expect(comOffset.inicio).toBe(`${DIA}T17:00:00.000Z`);

    // Mesmo horário escrito em Z: conflita com o de -03:00.
    const emZ = await agendar(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: `${DIA}T17:00:00Z`,
    });
    expect(emZ.status()).toBe(409);
    expect(await emZ.text()).toContain(MENSAGEM_CONFLITO);

    // E o contrário: criado em Z, conflita com o mesmo horário escrito em -03:00.
    const emZOutro = await criarOk(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: `${DIA}T18:00:00Z`,
    });
    expect(emZOutro.inicio).toBe(`${DIA}T18:00:00.000Z`);
    const emOffsetDeZ = await agendar(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('15:00'),
    });
    expect(emOffsetDeZ.status()).toBe(409);
  });

  test('400 para corpo malformado: sem fuso, minuto não inteiro, sem serviços, id inválido, admin sem cliente', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Malformado');
    const cliente = await clienteDaBarbearia(request, c, 'Malformado');
    const base = {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    };

    const semFuso = await agendar(request, c.admin, { ...base, inicio: `${DIA}T10:00:00` });
    expect(semFuso.status()).toBe(400);

    const segundos = await agendar(request, c.admin, {
      ...base,
      inicio: `${DIA}T10:00:30${OFFSET_SAO_PAULO}`,
    });
    expect(segundos.status()).toBe(400);

    const semServicos = await agendar(request, c.admin, { ...base, servicoIds: [] });
    expect(semServicos.status()).toBe(400);

    const profissionalInvalido = await agendar(request, c.admin, {
      ...base,
      profissionalId: 'nao-e-um-uuid',
    });
    expect(profissionalInvalido.status()).toBe(400);

    const adminSemCliente = await agendar(request, c.admin, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    expect(adminSemCliente.status()).toBe(400);
  });

  test('422 para regras: passado, fora da jornada, serviço não executado, observações acima de 300', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Regras');
    const cliente = await clienteDaBarbearia(request, c, 'Regras');
    const base = { clienteId: cliente.clienteId, profissionalId: c.principal };

    // 2020-01-06 é segunda-feira, fixa e no passado.
    const noPassado = await agendar(request, c.admin, {
      ...base,
      servicoIds: [c.corte],
      inicio: '2020-01-06T10:00:00-03:00',
    });
    expect(noPassado.status()).toBe(422);

    // Jornada termina às 18:00.
    const foraDaJornada = await agendar(request, c.admin, {
      ...base,
      servicoIds: [c.corte],
      inicio: horario('20:00'),
    });
    expect(foraDaJornada.status()).toBe(422);

    // O profissional "outro" só executa o corte.
    const naoExecuta = await agendar(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.outro,
      servicoIds: [c.barba],
      inicio: horario('10:00'),
    });
    expect(naoExecuta.status()).toBe(422);

    const observacoesDemais = await agendar(request, c.admin, {
      ...base,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
      observacoes: 'x'.repeat(301),
    });
    expect(observacoesDemais.status()).toBe(422);
  });

  test('observações com 300 caracteres são aceitas', async ({ request }) => {
    const c = await criarCenario(request, 'Agenda Observacoes');
    const cliente = await clienteDaBarbearia(request, c, 'Observacoes');

    const limite = await criarOk(request, c.admin, {
      clienteId: cliente.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
      observacoes: 'x'.repeat(300),
    });

    expect(limite.status).toBe('agendado');
    expect(limite.observacoes).toHaveLength(300);
  });

  test('sobreposição do mesmo profissional é 409; termina às 10:30 não impede 10:30; outro profissional não conflita', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Sobreposicao');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const bruno = await clienteDaBarbearia(request, c, 'Bruno');
    await criarOk(request, c.admin, {
      clienteId: ana.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });

    const sobreposto = await agendar(request, c.admin, {
      clienteId: bruno.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:15'),
    });
    expect(sobreposto.status()).toBe(409);
    expect(await sobreposto.text()).toContain(MENSAGEM_CONFLITO);

    const iniciaAntes = await agendar(request, c.admin, {
      clienteId: bruno.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('09:45'),
    });
    expect(iniciaAntes.status()).toBe(409);

    // A borda é semiaberta: começar às 10:30, quando o outro termina, é permitido.
    const naBorda = await criarOk(request, c.admin, {
      clienteId: bruno.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:30'),
    });
    expect(naBorda.inicio).toBe(`${DIA}T13:30:00.000Z`);

    // Outro profissional, no mesmo horário: não conflita.
    await criarOk(request, c.admin, {
      clienteId: bruno.clienteId,
      profissionalId: c.outro,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
  });

  test('cancelado libera o horário: cancelar e recriar no mesmo horário funciona', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Liberacao');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const primeiro = await criarOk(request, c.admin, {
      clienteId: ana.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });

    const cancelado = await cancelar(request, c.admin, primeiro.id, { motivo: 'Troca de horário' });
    expect(cancelado.status()).toBe(200);

    const recriado = await criarOk(request, c.admin, {
      clienteId: ana.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    expect(recriado.id).not.toBe(primeiro.id);
    expect(recriado.status).toBe('agendado');
  });

  test('Idempotency-Key: repetição devolve o mesmo id sem segundo registro; conteúdo diferente é 422', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Idempotencia');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const chave = `chave-${randomUUID()}`;
    const corpo = {
      clienteId: ana.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    };

    const primeira = await agendar(request, c.admin, corpo, { 'Idempotency-Key': chave });
    expect(primeira.status()).toBe(201);
    const id = ((await primeira.json()) as AgendamentoApi).id;

    const repetida = await agendar(request, c.admin, corpo, { 'Idempotency-Key': chave });
    expect(repetida.status()).toBe(201);
    expect(((await repetida.json()) as AgendamentoApi).id).toBe(id);

    const lista = await lerLista(
      await listar(request, c.admin, `?profissionalId=${c.principal}&de=${DIA}&ate=${DIA}`),
    );
    expect(lista.total).toBe(1);

    const outroConteudo = await agendar(
      request,
      c.admin,
      { ...corpo, inicio: horario('11:00') },
      { 'Idempotency-Key': chave },
    );
    expect(outroConteudo.status()).toBe(422);
  });

  test('lista: administrador vê tudo; barbeiro só os seus; cliente só os seus; sem observações, motivo nem histórico', async ({
    request,
  }) => {
    const { c, ana, bruno, barbeiro, a1, b1, c1 } = await cenarioComTresAgendamentos(
      request,
      'Agenda Visoes',
    );

    const admin = await lerLista(await listar(request, c.admin));
    expect(admin.total).toBe(3);
    expect(admin.itens.map((i) => i.id).sort()).toEqual([a1.id, b1.id, c1.id].sort());

    const doBarbeiro = await lerLista(await listar(request, barbeiro));
    expect(doBarbeiro.total).toBe(1);
    expect(doBarbeiro.itens.map((i) => i.id)).toEqual([a1.id]);

    const doCliente = await lerLista(await listar(request, ana));
    expect(doCliente.total).toBe(2);
    expect(doCliente.itens.map((i) => i.id).sort()).toEqual([a1.id, c1.id].sort());

    const doOutroCliente = await lerLista(await listar(request, bruno));
    expect(doOutroCliente.itens.map((i) => i.id)).toEqual([b1.id]);

    for (const item of admin.itens) {
      expect(item).not.toHaveProperty('observacoes');
      expect(item).not.toHaveProperty('motivoCancelamento');
      expect(item).not.toHaveProperty('historico');
    }
  });

  test('lista: filtros, ordenação e paginação', async ({ request }) => {
    const { c, ana, bruno, a1, b1, c1 } = await cenarioComTresAgendamentos(
      request,
      'Agenda Filtros',
    );

    const dia = await lerLista(await listar(request, c.admin, `?de=${DIA}&ate=${DIA}`));
    expect(dia.total).toBe(3);
    const proximoDia = await lerLista(await listar(request, c.admin, `?de=${DIA_SEGUINTE}`));
    expect(proximoDia.total).toBe(0);

    const decrescente = await lerLista(await listar(request, c.admin, '?ordenar=-inicio'));
    expect(decrescente.itens.map((i) => i.id)).toEqual([c1.id, b1.id, a1.id]);

    const pagina2 = await lerLista(
      await listar(request, c.admin, '?ordenar=inicio&pagina=2&tamanho=2'),
    );
    expect(pagina2).toMatchObject({ pagina: 2, tamanho: 2, total: 3 });
    expect(pagina2.itens.map((i) => i.id)).toEqual([c1.id]);

    const doOutro = await lerLista(await listar(request, c.admin, `?profissionalId=${c.outro}`));
    expect(doOutro.itens.map((i) => i.id).sort()).toEqual([b1.id, c1.id].sort());

    const doBruno = await lerLista(await listar(request, c.admin, `?clienteId=${bruno.clienteId}`));
    expect(doBruno.itens.map((i) => i.id)).toEqual([b1.id]);

    const doAna = await lerLista(await listar(request, c.admin, `?clienteId=${ana.clienteId}`));
    expect(doAna.total).toBe(2);

    const cancelados = await lerLista(await listar(request, c.admin, '?status=cancelado'));
    expect(cancelados.total).toBe(0);
    const doisStatus = await lerLista(await listar(request, c.admin, '?status=agendado,cancelado'));
    expect(doisStatus.total).toBe(3);

    const porServico = await lerLista(await listar(request, c.admin, `?servicoId=${c.corte}`));
    expect(porServico.total).toBe(3);
    const semBarba = await lerLista(await listar(request, c.admin, `?servicoId=${c.barba}`));
    expect(semBarba.total).toBe(0);

    const statusInvalido = await listar(request, c.admin, '?status=foo');
    expect(statusInvalido.status()).toBe(400);
  });

  test('detalhe: administrador vê cliente.id e motivo; barbeiro e cliente não; alheio é 404', async ({
    request,
  }) => {
    const { c, ana, bruno, barbeiro, a1, b1 } = await cenarioComTresAgendamentos(
      request,
      'Agenda Detalhe',
    );
    const motivo = 'Motivo de teste do detalhe';
    expect((await cancelar(request, c.admin, a1.id, { motivo })).status()).toBe(200);

    const admin = await detalhe(request, c.admin, a1.id);
    expect(admin.status()).toBe(200);
    expect(admin.headers()['cache-control']).toBe('no-store');
    const corpoAdmin = (await admin.json()) as AgendamentoApi;
    expect(corpoAdmin.cliente.id).toBe(ana.clienteId);
    expect(corpoAdmin.motivoCancelamento).toBe(motivo);

    const doBarbeiro = await detalhe(request, barbeiro, a1.id);
    expect(doBarbeiro.status()).toBe(200);
    expect(doBarbeiro.headers()['cache-control']).toBe('no-store');
    const corpoBarbeiro = (await doBarbeiro.json()) as AgendamentoApi;
    expect(corpoBarbeiro.cliente).not.toHaveProperty('id');
    expect(corpoBarbeiro).not.toHaveProperty('motivoCancelamento');

    const doCliente = await detalhe(request, ana, a1.id);
    expect(doCliente.status()).toBe(200);
    const corpoCliente = (await doCliente.json()) as AgendamentoApi;
    expect(corpoCliente.cliente).not.toHaveProperty('id');
    expect(corpoCliente).not.toHaveProperty('motivoCancelamento');

    // Agendamento alheio ao papel é indistinguível de inexistente.
    expect((await detalhe(request, bruno, a1.id)).status()).toBe(404);
    expect((await detalhe(request, barbeiro, b1.id)).status()).toBe(404);
  });

  test('cancelar: administrador cancela com motivo; de novo responde 200 sem histórico novo', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Cancela Admin');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const criado = await criarOk(request, c.admin, {
      clienteId: ana.clienteId,
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });

    const primeiro = await cancelar(request, c.admin, criado.id, { motivo: 'Motivo fictício' });
    expect(primeiro.status()).toBe(200);
    expect(primeiro.headers()['cache-control']).toBe('no-store');
    const corpo = (await primeiro.json()) as AgendamentoApi;
    expect(corpo).toMatchObject({ status: 'cancelado', motivoCancelamento: 'Motivo fictício' });
    expect(corpo.historico).toHaveLength(2);

    const segundo = await cancelar(request, c.admin, criado.id);
    expect(segundo.status()).toBe(200);
    const corpoSegundo = (await segundo.json()) as AgendamentoApi;
    expect(corpoSegundo.status).toBe('cancelado');
    expect(corpoSegundo.historico).toHaveLength(2);
  });

  test('cancelar: cliente cancela o seu; com motivo é 422; de outro cliente e de barbeiro são 403', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Cancela Cliente');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const bruno = await clienteDaBarbearia(request, c, 'Bruno');
    const barbeiro = await barbeiroDo(request, c, c.principal);

    const dela = await criarOk(request, ana, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    const cancelado = await cancelar(request, ana, dela.id);
    expect(cancelado.status()).toBe(200);
    expect(cancelado.headers()['cache-control']).toBe('no-store');
    const corpo = (await cancelado.json()) as AgendamentoApi;
    expect(corpo.status).toBe('cancelado');
    expect(corpo).not.toHaveProperty('motivoCancelamento');

    const comMotivo = await criarOk(request, ana, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('11:00'),
    });
    expect(
      (await cancelar(request, ana, comMotivo.id, { motivo: 'Quero outro dia' })).status(),
    ).toBe(422);

    expect((await cancelar(request, bruno, comMotivo.id)).status()).toBe(403);
    expect((await cancelar(request, barbeiro, comMotivo.id)).status()).toBe(403);
  });

  test('outra barbearia: pela própria barbearia é 404; com cabeçalho sem vínculo é 403', async ({
    request,
  }) => {
    const c1 = await criarCenario(request, 'Agenda Barbearia Um');
    const c2 = await criarCenario(request, 'Agenda Barbearia Dois');
    const ana = await clienteDaBarbearia(request, c1, 'Ana');
    const criado = await criarOk(request, c1.admin, {
      clienteId: ana.clienteId,
      profissionalId: c1.principal,
      servicoIds: [c1.corte],
      inicio: horario('10:00'),
    });

    expect((await cancelar(request, c2.admin, criado.id)).status()).toBe(404);
    expect((await detalhe(request, c2.admin, criado.id)).status()).toBe(404);
    // Cabeçalho de barbearia em que a conta não tem vínculo: a guarda responde 403 (ADR 0026).
    const semVinculo = { ...c2.admin, barbeariaId: c1.admin.barbeariaId };
    expect((await detalhe(request, semVinculo, criado.id)).status()).toBe(403);
    expect((await cancelar(request, semVinculo, criado.id)).status()).toBe(403);
  });

  test('sentinela: observação e motivo não aparecem na lista nem em erro de quem não é administrador', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Sentinela');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const barbeiro = await barbeiroDo(request, c, c.principal);
    const tag = randomUUID();
    const sentinelaObs = `SENTINELA-OBS-${tag}`;
    const sentinelaMotivo = `SENTINELA-MOT-${tag}`;

    const comObs = await criarOk(request, ana, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
      observacoes: sentinelaObs,
    });
    expect(
      (await cancelar(request, c.admin, comObs.id, { motivo: sentinelaMotivo })).status(),
    ).toBe(200);

    for (const ator of [barbeiro, ana]) {
      const r = await listar(request, ator);
      expect(r.status()).toBe(200);
      const texto = await r.text();
      expect(texto).toContain(comObs.id);
      expect(texto).not.toContain(sentinelaObs);
      expect(texto).not.toContain(sentinelaMotivo);
    }

    const outro = await criarOk(request, ana, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('11:00'),
    });
    const motivoDoCliente = await cancelar(request, ana, outro.id, {
      motivo: sentinelaMotivo,
    });
    expect(motivoDoCliente.status()).toBe(422);
    expect(await motivoDoCliente.text()).not.toContain(sentinelaMotivo);

    const cancelaBarbeiro = await cancelar(request, barbeiro, outro.id, {
      motivo: sentinelaMotivo,
    });
    expect(cancelaBarbeiro.status()).toBe(403);
    expect(await cancelaBarbeiro.text()).not.toContain(sentinelaMotivo);
  });
});

test.describe('API: horários disponíveis e "qualquer profissional" (spec 0012)', () => {
  function horarios(request: APIRequestContext, ator: Ator, consulta: string) {
    return request.get(`${API}/v1/agendamentos/horarios-disponiveis?${consulta}`, {
      headers: comoAtor(ator),
    });
  }

  async function horasLivres(
    request: APIRequestContext,
    ator: Ator,
    consulta: string,
  ): Promise<string[]> {
    const r = await horarios(request, ator, consulta);
    expect(r.status()).toBe(200);
    expect(r.headers()['cache-control']).toBe('no-store');
    return ((await r.json()) as { inicios: { hora: string }[] }).inicios.map((i) => i.hora);
  }

  test('consulta, criação com profissional escolhido e com "qualquer"', async ({ request }) => {
    const c = await criarCenario(request, 'Agenda Disponibilidade');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const consulta = `data=${DIA}&servicoIds=${c.corte}&profissionalId=`;

    const antes = await horasLivres(request, ana, `${consulta}${c.principal}`);
    expect(antes.slice(0, 2)).toEqual(['09:00', '09:15']);
    expect(antes.at(-1)).toBe('17:30');

    const escolhido = await criarOk(request, ana, {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    const depois = await horasLivres(request, ana, `${consulta}${c.principal}`);
    expect(depois).not.toContain('09:45');
    expect(depois).not.toContain('10:15');
    expect(depois).toContain('10:30');

    const desconsiderando = await horasLivres(
      request,
      ana,
      `${consulta}${c.principal}&desconsiderarAgendamentoId=${escolhido.id}`,
    );
    expect(desconsiderando).toContain('10:15');

    // "Qualquer": às 10:00 só o outro profissional está livre.
    expect(await horasLivres(request, ana, `${consulta}qualquer`)).toContain('10:00');
    const automatico = await criarOk(request, ana, {
      profissionalId: 'qualquer',
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    expect(automatico.profissional.id).toBe(c.outro);
    expect(await horasLivres(request, ana, `${consulta}qualquer`)).not.toContain('10:00');
    const semVaga = await agendar(request, ana, {
      profissionalId: 'qualquer',
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    expect(semVaga.status()).toBe(409);
  });

  test('além de 7 dias: cliente recebe 422 na consulta e na criação; administrador passa', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda Janela');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const longe = diaEmSaoPaulo(10);
    const consulta = `data=${longe}&servicoIds=${c.corte}&profissionalId=${c.principal}`;
    const corpo = {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: `${longe}T10:00:00${OFFSET_SAO_PAULO}`,
    };

    expect((await horarios(request, ana, consulta)).status()).toBe(422);
    expect((await agendar(request, ana, corpo)).status()).toBe(422);
    expect((await horarios(request, c.admin, consulta)).status()).toBe(200);
    await criarOk(request, c.admin, { ...corpo, clienteId: ana.clienteId });
  });
});

test.describe('API: agendamento pelo app do cliente (spec 0015)', () => {
  const camposDe = async (r: APIResponse): Promise<string[]> =>
    ((await r.json()) as { erros?: { campo: string }[] }).erros?.map((e) => e.campo) ?? [];

  test('consulta sem `data` é o hoje da barbearia; cadastro desativado recebe `clienteId` e nada é criado', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda App Desativado');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const url = `${API}/v1/agendamentos/horarios-disponiveis?servicoIds=${c.corte}&profissionalId=qualquer`;

    const antes = diaEmSaoPaulo(0);
    const hoje = await request.get(url, { headers: comoAtor(ana) });
    const depois = diaEmSaoPaulo(0);
    expect(hoje.status()).toBe(200);
    const corpo = (await hoje.json()) as { data: string; fuso: string };
    expect([antes, depois]).toContain(corpo.data);
    expect(corpo.fuso).toBe('America/Sao_Paulo');

    const desativado = await request.patch(`${API}/v1/clientes/${ana.clienteId}`, {
      headers: comoAtor(c.admin),
      data: { ativo: false },
    });
    expect(desativado.status()).toBe(200);

    const consulta = await request.get(url, { headers: comoAtor(ana) });
    expect(consulta.status()).toBe(422);
    expect(await camposDe(consulta)).toEqual(['clienteId']);
    const criacao = await agendar(request, ana, {
      profissionalId: 'qualquer',
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    });
    expect(criacao.status()).toBe(422);
    expect(await camposDe(criacao)).toEqual(['clienteId']);
    expect((await lerLista(await listar(request, c.admin))).total).toBe(0);
  });

  test('dois clientes no mesmo horário: um 201 e um 409', async ({ request }) => {
    const c = await criarCenario(request, 'Agenda App Corrida');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const bruno = await clienteDaBarbearia(request, c, 'Bruno');
    const corpo = {
      profissionalId: c.principal,
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    };

    const respostas = await Promise.all([
      agendar(request, ana, corpo, { 'Idempotency-Key': `chave-${randomUUID()}` }),
      agendar(request, bruno, corpo, { 'Idempotency-Key': `chave-${randomUUID()}` }),
    ]);

    expect(respostas.map((r) => r.status()).sort()).toEqual([201, 409]);
  });

  test('repetir com "qualquer" e a mesma chave devolve o mesmo id, visível na agenda', async ({
    request,
  }) => {
    const c = await criarCenario(request, 'Agenda App Repeticao');
    const ana = await clienteDaBarbearia(request, c, 'Ana');
    const chave = `${Date.now().toString(36)}-repeticao`;
    const corpo = {
      profissionalId: 'qualquer',
      servicoIds: [c.corte],
      inicio: horario('10:00'),
    };

    const primeira = await agendar(request, ana, corpo, { 'Idempotency-Key': chave });
    const segunda = await agendar(request, ana, corpo, { 'Idempotency-Key': chave });

    expect([primeira.status(), segunda.status()]).toEqual([201, 201]);
    const id = ((await primeira.json()) as AgendamentoApi).id;
    expect(((await segunda.json()) as AgendamentoApi).id).toBe(id);
    const agenda = await request.get(`${API}/v1/agendamentos/agenda?data=${DIA}`, {
      headers: comoAtor(c.admin),
    });
    expect(agenda.status()).toBe(200);
    const { agendamentos } = (await agenda.json()) as { agendamentos: { id: string }[] };
    expect(agendamentos.map((a) => a.id)).toEqual([id]);
  });
});
