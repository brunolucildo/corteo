import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { abrirFluxo, escutar, type FluxoAberto } from '../../../../test/fluxo-sse.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { AppModule } from '../../../app.module.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import {
  PublicadorEventos,
  type AgendamentoCriado,
  type DadosDeEventoDeAgendamento,
} from '../../../shared/eventos.js';
import { Relogio } from '../../../shared/relogio.js';
import { ConexoesTempoReal } from '../application/conexoes.js';

// Spec 0013 com a API inteira e PostgreSQL real: quem recebe o quê e quando a conexão cai. Os eventos de
// domínio são publicados à mão (a emissão por caso de uso está nos testes de cada módulo e no E2E).
// Dados FICTÍCIOS; o relógio é o do teste e o temporizador é chamado por `pulsar()`.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const PROF_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROF_2 = 'abababab-abab-4bab-8bab-abababababab';
const CLIENTE_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLIENTE_2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SENHA = 'Senha#123';
const VARIAVEIS = ['DATABASE_URL', 'JWT_SEGREDO', 'LIMITE_SEGREDO'] as const;

interface Ator {
  contaId: string;
  token: string;
}

describe('tempo real (PostgreSQL real, spec 0013)', () => {
  let ambiente: AmbienteBanco;
  let app: INestApplication;
  let base: string;
  let publicador: PublicadorEventos;
  let conexoes: ConexoesTempoReal;
  let fechada = false;
  const relogio = new RelogioFixo(new Date('2027-01-05T12:00:00.000Z'));
  const anteriores = new Map<string, string | undefined>();
  const abertos: FluxoAberto[] = [];
  let admin: Ator;
  let barbeiro: Ator;
  let outroBarbeiro: Ator;
  let cliente: Ator;
  let outroCliente: Ator;
  let adminB: Ator;

  async function chamar(caminho: string, corpo: unknown, cabecalhos: Record<string, string> = {}) {
    return fetch(`${base}/v1/autenticacao/${caminho}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...cabecalhos },
      body: JSON.stringify(corpo),
    });
  }

  async function entrar(email: string): Promise<string> {
    const resposta = await chamar('entrar', { email, senha: SENHA, modo: 'corpo' });
    return ((await resposta.json()) as { tokenAcesso: string }).tokenAcesso;
  }

  async function conta(rotulo: string, barbearia: string, papel: string): Promise<Ator> {
    const email = `${rotulo}@exemplo.invalid`;
    const cadastro = await chamar('cadastro', {
      nome: 'Pessoa Ficticia',
      email,
      senha: SENHA,
      termosVersao: '2026-12-22-provisorio',
      privacidadeVersao: '2026-12-22-provisorio',
    });
    const { id } = (await cadastro.json()) as { id: string };
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, $3, true, now(), now())`,
      [barbearia, id, papel],
    );
    return { contaId: id, token: await entrar(email) };
  }

  async function abrir(ator: Ator, barbearia = BARBEARIA_A): Promise<FluxoAberto> {
    const fluxo = await abrirFluxo(base, {
      Authorization: `Bearer ${ator.token}`,
      'X-Barbearia': barbearia,
    });
    expect(fluxo.resposta.status).toBe(200);
    await fluxo.ate(1);
    abertos.push(fluxo);
    return fluxo;
  }

  const agendamentoDe = (
    profissionalId: string,
    clienteId: string,
    tenantId = BARBEARIA_A,
  ): DadosDeEventoDeAgendamento => ({
    tenantId,
    agendamentoId: randomUUID(),
    clienteId,
    profissionalId,
    inicio: '2027-01-11T13:00:00.000Z',
    fim: '2027-01-11T13:30:00.000Z',
    atorContaId: admin.contaId,
    atorPapel: 'administrador',
  });

  const publicar = (dados: DadosDeEventoDeAgendamento) =>
    publicador.publicar<AgendamentoCriado>({ nome: 'AgendamentoCriado', ...dados });

  /** Marca o fim: tudo o que veio antes já chegou. Devolve os tipos entre a abertura e a marca. */
  async function recebidos(fluxo: FluxoAberto, barbearia = BARBEARIA_A): Promise<string[]> {
    const marca = `marca-${randomUUID()}`;
    conexoes.publicar(barbearia, () => [
      {
        destino: { tipo: 'barbearia', barbeariaId: barbearia },
        evento: { id: marca, tipo: 'conexao.aberta', instante: relogio.agora().toISOString() },
      },
    ]);
    while (!fluxo.eventos.some((e) => e.id === marca)) {
      await new Promise((resolver) => setTimeout(resolver, 10));
    }
    const antes = fluxo.eventos.slice(
      1,
      fluxo.eventos.findIndex((e) => e.id === marca),
    );
    // As marcas de outras chamadas também chegam: não contam.
    return antes.filter((e) => !e.id.startsWith('marca-')).map((e) => e.tipo);
  }

  const motivoDoFim = async (fluxo: FluxoAberto) => {
    await fluxo.fim;
    expect(fluxo.eventos.at(-1)!.tipo).toBe('conexao.encerrada');
    return fluxo.eventos.at(-1)!['motivo'];
  };

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    for (const nome of VARIAVEIS) anteriores.set(nome, process.env[nome]);
    process.env['DATABASE_URL'] = ambiente.urlApp;
    process.env['JWT_SEGREDO'] = 'segredo-ficticio-de-teste-0123456789abcdef';
    process.env['LIMITE_SEGREDO'] = 'limite-ficticio-de-teste-0123456789abcdef';
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Alfa Ficticia', 'AAAAAAAA', 'America/Sao_Paulo'),
         ($2, 'Beta Ficticia', 'BBBBBBBB', 'America/Sao_Paulo')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Relogio)
      .useValue(relogio)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    base = await escutar(app);
    publicador = app.get(PublicadorEventos);
    conexoes = app.get(ConexoesTempoReal);

    admin = await conta('admin', BARBEARIA_A, 'administrador');
    barbeiro = await conta('barbeiro', BARBEARIA_A, 'barbeiro');
    outroBarbeiro = await conta('outro-barbeiro', BARBEARIA_A, 'barbeiro');
    cliente = await conta('cliente', BARBEARIA_A, 'cliente');
    outroCliente = await conta('outro-cliente', BARBEARIA_A, 'cliente');
    adminB = await conta('admin-b', BARBEARIA_B, 'administrador');
    for (const [id, ator] of [
      [PROF_1, barbeiro],
      [PROF_2, outroBarbeiro],
    ] as const) {
      await ambiente.poolAdmin.query(
        `insert into profissional (id, tenant_id, nome_exibicao, ativo, conta_id, criado_em, atualizado_em)
         values ($1, $2, 'Profissional Ficticio', true, $3, now(), now())`,
        [id, BARBEARIA_A, ator.contaId],
      );
    }
    for (const [id, ator] of [
      [CLIENTE_1, cliente],
      [CLIENTE_2, outroCliente],
    ] as const) {
      await ambiente.poolAdmin.query(
        `insert into cliente (id, tenant_id, nome, conta_id, ativo, criado_em, atualizado_em)
         values ($1, $2, 'Cliente Ficticio', $3, true, now(), now())`,
        [id, BARBEARIA_A, ator.contaId],
      );
    }
  }, 180_000);

  afterEach(() => {
    for (const fluxo of abertos.splice(0)) fluxo.fechar();
  });

  afterAll(async () => {
    if (!fechada) await app?.close();
    for (const [nome, valor] of anteriores) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
    await ambiente?.parar();
  });

  it('filtra por papel: os outros barbeiro e cliente só veem a disponibilidade', async () => {
    const fluxos = await Promise.all(
      [admin, barbeiro, cliente, outroBarbeiro, outroCliente].map((ator) => abrir(ator)),
    );

    await publicar(agendamentoDe(PROF_1, CLIENTE_1));

    const completo = ['agendamento.criado', 'disponibilidade.alterada'];
    const soDisponibilidade = ['disponibilidade.alterada'];
    const tipos = await Promise.all(fluxos.map((fluxo) => recebidos(fluxo)));
    expect(tipos).toEqual([completo, completo, completo, soDisponibilidade, soDisponibilidade]);
    for (const fluxo of fluxos) {
      expect(fluxo.texto()).not.toContain(CLIENTE_1);
      expect(fluxo.texto()).not.toContain(admin.contaId);
    }
  });

  it('isola as barbearias, também quando o id vem em maiúsculas', async () => {
    const [deA, deB] = [await abrir(admin), await abrir(adminB, BARBEARIA_B)];
    const maiusculas = await abrir(admin, BARBEARIA_A.toUpperCase());

    await publicar(agendamentoDe(PROF_1, CLIENTE_1, BARBEARIA_A.toUpperCase()));

    expect(await recebidos(deA)).toHaveLength(2);
    expect(await recebidos(maiusculas)).toContain('agendamento.criado');
    expect(await recebidos(deB, BARBEARIA_B)).toEqual([]);
  });

  it('evento endereçado a uma conta não chega ao administrador', async () => {
    const [doAdmin, doCliente] = [await abrir(admin), await abrir(cliente)];

    conexoes.publicar(BARBEARIA_A, () => [
      {
        destino: { tipo: 'conta', barbeariaId: BARBEARIA_A, contaId: cliente.contaId },
        evento: { id: 'so-da-conta', tipo: 'conexao.aberta', instante: '2027-01-05T12:00:00.000Z' },
      },
    ]);

    expect(await recebidos(doCliente)).toHaveLength(1);
    expect(await recebidos(doAdmin)).toEqual([]);
  });

  it('manda o batimento como comentário e segue aberta', async () => {
    const fluxo = await abrir(admin);
    relogio.avancarMs(25_000);
    await conexoes.pulsar();

    expect(await recebidos(fluxo)).toEqual([]);
    expect(fluxo.texto()).toContain(': batimento');
  });

  it('a sessão encerrada derruba a conexão na revalidação', async () => {
    const outraSessao = { ...admin, token: await entrar('admin@exemplo.invalid') };
    const fluxo = await abrir(outraSessao);
    const saida = await fetch(`${base}/v1/autenticacao/sessoes`, {
      headers: { Authorization: `Bearer ${outraSessao.token}` },
    });
    const { itens } = (await saida.json()) as { itens: { id: string; atual: boolean }[] };
    await fetch(`${base}/v1/autenticacao/sessoes/${itens.find((s) => s.atual)!.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${outraSessao.token}` },
    });

    relogio.avancarMs(25_000);
    await conexoes.pulsar();

    expect(await motivoDoFim(fluxo)).toBe('sessao_expirada');
  });

  it.each([
    ['vínculo desativado', 'ativo = false', 'ativo = true'],
    ['papel trocado', "papel = 'barbeiro'", "papel = 'cliente'"],
  ])('%s encerra com acesso_alterado', async (_caso, mudanca, volta) => {
    const fluxo = await abrir(outroCliente);
    const alterar = (atribuicao: string) =>
      ambiente.poolAdmin.query(`update vinculo set ${atribuicao} where conta_id = $1`, [
        outroCliente.contaId,
      ]);
    await alterar(mudanca);
    try {
      relogio.avancarMs(25_000);
      await conexoes.pulsar();
      expect(await motivoDoFim(fluxo)).toBe('acesso_alterado');
    } finally {
      await alterar(volta);
    }
  });

  it('a 6ª conexão da conta derruba a mais antiga', async () => {
    const fluxos: FluxoAberto[] = [];
    for (let i = 0; i < 6; i++) fluxos.push(await abrir(cliente));

    expect(await motivoDoFim(fluxos[0]!)).toBe('limite');
    // As abortadas pelos testes anteriores saem quando o servidor percebe.
    await vi.waitFor(() => expect(conexoes.total).toBe(5));
  });

  it('vencido o token, nada mais é entregue', async () => {
    const fluxo = await abrir(admin);
    relogio.avancarMs(16 * 60 * 1000);

    await publicar(agendamentoDe(PROF_1, CLIENTE_1));

    expect(await motivoDoFim(fluxo)).toBe('sessao_expirada');
    expect(fluxo.eventos.map((e) => e.tipo)).toEqual(['conexao.aberta', 'conexao.encerrada']);
  });

  it('app.close() termina com a conexão aberta, avisando "servidor"', async () => {
    const novo = { ...admin, token: await entrar('admin@exemplo.invalid') };
    const fluxo = await abrir(novo);

    await app.close();
    fechada = true;

    expect(await motivoDoFim(fluxo)).toBe('servidor');
  }, 15_000);
});
