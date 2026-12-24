import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../../app.module.js';
import { SondaBanco } from '../../../infrastructure/sonda-banco.js';
import { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../../shared/autenticacao/index.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import {
  ExecutorTransacional,
  type TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import { Relogio } from '../../../shared/relogio.js';
import { ClientesDaBarbearia } from '../../clientes/index.js';
import {
  ProfissionaisDaBarbearia,
  somarDias,
  type DiaDeHorarios,
} from '../../profissionais/index.js';
import { ServicosDaBarbearia } from '../../servicos/index.js';
import { ConflitoDeHorarioError } from '../application/erros.js';
import {
  RepositorioAgendamento,
  type Agendamento,
  type AgendamentoDaLista,
  type AuditoriaAgendamento,
  type Cancelamento,
  type LinhaDeAgendamento,
  type NovoAgendamento,
  type RecorteDeAgendamentos,
} from '../application/portas.js';
import type { EventoDeAgendamento } from '../../../shared/eventos.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';

// Dados FICTÍCIOS. HTTP real (guardas, validação, mapeamento de erro, DTO, cabeçalhos) sem Docker: a
// gravação e as consultas de outros módulos são dublês em memória. A regra de negócio com PostgreSQL
// real está em infrastructure/*.integration.spec.ts; o caminho completo, no E2E de API.

const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const PROFISSIONAL_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROFISSIONAL_2 = 'abababab-abab-4bab-8bab-abababababab';
const CLIENTE_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLIENTE_2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SERVICO_CORTE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SERVICO_BARBA = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const AGENDAMENTO_DE_B = '77777777-7777-4777-8777-777777777777';
/** Seis dias antes de `DIA_10H_SP`: dentro da janela do cliente (spec 0012). */
const AGORA = new Date('2027-01-05T12:00:00.000Z');
const DIA_10H_SP = '2027-01-11T10:00:00-03:00';
const ORIGEM_WEB = 'http://web.exemplo.invalid';

const CONTAS: Record<string, string> = {
  'token-admin': 'conta-admin',
  'token-cliente': 'conta-cliente',
  'token-cliente2': 'conta-cliente2',
  'token-barbeiro': 'conta-barbeiro',
};
/** Vínculo de cada conta: uma barbearia só (todas as contas de teste são de A). */
const VINCULOS: Record<string, { barbearia: string; papel: Papel }> = {
  'conta-admin': { barbearia: BARBEARIA_A, papel: 'administrador' },
  'conta-cliente': { barbearia: BARBEARIA_A, papel: 'cliente' },
  'conta-cliente2': { barbearia: BARBEARIA_A, papel: 'cliente' },
  'conta-barbeiro': { barbearia: BARBEARIA_A, papel: 'barbeiro' },
};

// Sentinelas: nenhum deles pode sair em resposta de quem não é administrador, nem em log nem em erro.
const SENTINELA_OBS = 'SENTINELA-OBS-APP-5d2e';
const SENTINELA_MOTIVO = 'SENTINELA-MOTIVO-APP-5d2e';
const SENTINELA_ERRO = 'SENTINELA-ERRO-APP-5d2e';

interface Registro extends Agendamento {
  barbeariaId: string;
}

const estado: {
  agendamentos: Registro[];
  chaves: Map<string, { id: string; resumo: string }>;
  auditorias: AuditoriaAgendamento[];
  eventos: EventoDeAgendamento[];
  falharAoInserir: Error | undefined;
} = {
  agendamentos: [],
  chaves: new Map(),
  auditorias: [],
  eventos: [],
  falharAoInserir: undefined,
};

const profissionais = new Map([
  [
    PROFISSIONAL_1,
    { nome: 'Profissional Um', ativo: true, contaId: 'conta-barbeiro' as string | undefined },
  ],
  [
    PROFISSIONAL_2,
    { nome: 'Profissional Dois', ativo: true, contaId: undefined as string | undefined },
  ],
]);
const clientes = new Map([
  [CLIENTE_1, { nome: 'Cliente Um', ativo: true, contaId: 'conta-cliente' as string | undefined }],
  [
    CLIENTE_2,
    { nome: 'Cliente Dois', ativo: true, contaId: 'conta-cliente2' as string | undefined },
  ],
]);
const servicos = new Map([
  [
    SERVICO_CORTE,
    {
      id: SERVICO_CORTE,
      nome: 'Corte',
      ativo: true,
      precoCentavos: 3000,
      duracaoMinutos: 30,
      tempoAdicionalMinutos: 0,
    },
  ],
  [
    SERVICO_BARBA,
    {
      id: SERVICO_BARBA,
      nome: 'Barba',
      ativo: true,
      precoCentavos: 2000,
      duracaoMinutos: 20,
      tempoAdicionalMinutos: 5,
    },
  ],
]);

function reiniciar(): void {
  estado.agendamentos = [];
  estado.chaves = new Map();
  estado.auditorias = [];
  estado.eventos = [];
  estado.falharAoInserir = undefined;
}

function sobrepoe(a: { inicio: Date; fim: Date }, b: { inicio: Date; fim: Date }): boolean {
  return a.inicio < b.fim && b.inicio < a.fim;
}

/** Mesma regra da restrição: mesmo profissional, intervalos sobrepostos, fora os cancelados. */
function verificarSobreposicao(
  barbeariaId: string,
  novo: { profissionalId: string; inicio: Date; fim: Date },
): void {
  const conflito = estado.agendamentos.some(
    (a) =>
      a.barbeariaId === barbeariaId &&
      a.profissionalId === novo.profissionalId &&
      a.status !== 'cancelado' &&
      sobrepoe(a, novo),
  );
  if (conflito) throw new ConflitoDeHorarioError();
}

function paraLinha(a: Registro): LinhaDeAgendamento {
  return {
    id: a.id,
    clienteId: a.clienteId,
    profissionalId: a.profissionalId,
    inicio: a.inicio,
    fim: a.fim,
    status: a.status,
    origem: a.origem,
    observacoes: a.observacoes,
    motivoCancelamento: a.motivoCancelamento,
    criadoEm: a.criadoEm,
    atualizadoEm: a.atualizadoEm,
  };
}

/** A lista não carrega observações nem motivo: a projeção é explícita. */
function paraLista(a: Registro): AgendamentoDaLista {
  return {
    id: a.id,
    clienteId: a.clienteId,
    profissionalId: a.profissionalId,
    inicio: a.inicio,
    fim: a.fim,
    status: a.status,
    origem: a.origem,
    criadoEm: a.criadoEm,
    atualizadoEm: a.atualizadoEm,
    itens: a.itens,
  };
}

class RepositorioEmMemoria extends RepositorioAgendamento {
  async travarChave(
    _tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    chave: string,
  ): Promise<void> {
    void barbeariaId;
    void contaId;
    void chave;
  }

  async buscarPorChave(_tx: TransacaoBanco, barbeariaId: string, contaId: string, chave: string) {
    const achado = estado.chaves.get(`${barbeariaId}|${contaId}|${chave}`);
    return achado && { id: achado.id, resumoPedido: achado.resumo };
  }

  async inserir(_tx: TransacaoBanco, barbeariaId: string, novo: NovoAgendamento): Promise<string> {
    if (estado.falharAoInserir) throw estado.falharAoInserir;
    verificarSobreposicao(barbeariaId, novo);
    const id = randomUUID();
    const registro: Registro = {
      id,
      barbeariaId,
      clienteId: novo.clienteId,
      profissionalId: novo.profissionalId,
      inicio: novo.inicio,
      fim: novo.fim,
      status: novo.status,
      origem: novo.origem,
      observacoes: novo.observacoes,
      motivoCancelamento: null,
      criadoEm: novo.criadoEm,
      atualizadoEm: novo.criadoEm,
      itens: novo.itens,
      historico: [novo.mudanca],
    };
    estado.agendamentos.push(registro);
    if (novo.chaveIdempotencia && novo.resumoPedido) {
      estado.chaves.set(`${barbeariaId}|${novo.criadoPorContaId}|${novo.chaveIdempotencia}`, {
        id,
        resumo: novo.resumoPedido,
      });
    }
    return id;
  }

  async buscar(
    _tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Agendamento | undefined> {
    const a = estado.agendamentos.find((r) => r.barbeariaId === barbeariaId && r.id === id);
    return a && { ...a, itens: [...a.itens], historico: [...a.historico] };
  }

  async travar(
    _tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<LinhaDeAgendamento | undefined> {
    const a = estado.agendamentos.find((r) => r.barbeariaId === barbeariaId && r.id === id);
    return a && paraLinha(a);
  }

  async cancelar(
    _tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    { motivo, mudanca }: Cancelamento,
  ): Promise<void> {
    const a = estado.agendamentos.find((r) => r.barbeariaId === barbeariaId && r.id === id);
    if (!a) throw new Error('agendamento_ausente');
    a.status = 'cancelado';
    a.motivoCancelamento = motivo;
    a.atualizadoEm = mudanca.ocorridoEm;
    a.historico.push(mudanca);
  }

  async listar(_tx: TransacaoBanco, barbeariaId: string, recorte: RecorteDeAgendamentos) {
    const filtrados = estado.agendamentos
      .filter((a) => a.barbeariaId === barbeariaId)
      .filter(
        (a) =>
          recorte.escopo.profissionalId === undefined ||
          a.profissionalId === recorte.escopo.profissionalId,
      )
      .filter(
        (a) => recorte.escopo.clienteId === undefined || a.clienteId === recorte.escopo.clienteId,
      )
      .sort((x, y) => x.inicio.getTime() - y.inicio.getTime());
    const ordenados = recorte.direcao === 'desc' ? [...filtrados].reverse() : filtrados;
    const pagina = ordenados.slice(
      (recorte.pagina - 1) * recorte.tamanho,
      recorte.pagina * recorte.tamanho,
    );
    const itens: AgendamentoDaLista[] = pagina.map(paraLista);
    return { itens, total: ordenados.length };
  }

  async ocupacoes(
    _tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
    de: Date,
    ate: Date,
    exceto?: string,
  ) {
    return estado.agendamentos.filter(
      (a) =>
        a.barbeariaId === barbeariaId &&
        ids.includes(a.profissionalId) &&
        a.status !== 'cancelado' &&
        a.id !== exceto &&
        a.inicio < ate &&
        a.fim > de,
    );
  }

  async cargaDoDia(): Promise<Map<string, number>> {
    return new Map();
  }

  async registrarEvento(_tx: TransacaoBanco, evento: EventoDeAgendamento): Promise<void> {
    estado.eventos.push(evento);
  }

  async auditar(
    _tx: TransacaoBanco,
    _barbeariaId: string,
    registro: AuditoriaAgendamento,
  ): Promise<void> {
    estado.auditorias.push(registro);
  }
}

class ProfissionaisEmMemoria extends ProfissionaisDaBarbearia {
  async travar(_tx: TransacaoBanco, _b: string, id: string) {
    const p = profissionais.get(id);
    return p && { ativo: p.ativo };
  }
  async executaTodos(): Promise<boolean> {
    return true;
  }
  async estaDisponivel(): Promise<boolean> {
    return true;
  }
  async consultar(_tx: TransacaoBanco, _b: string, id: string) {
    const p = profissionais.get(id);
    return p && { ativo: p.ativo };
  }
  async candidatos(): Promise<string[]> {
    return [...profissionais.keys()];
  }
  /** Todos os dias, das 09:00 às 18:00 de São Paulo. */
  async horariosDe(_tx: TransacaoBanco, _b: string, ids: string[], de: string, ate: string) {
    const dias = new Map<string, DiaDeHorarios>();
    for (let dia = de; dia <= ate; dia = somarDias(dia, 1)) {
      dias.set(dia, {
        faixas: [{ inicioMinuto: 540, fimMinuto: 1080 }],
        janelas: [
          {
            inicioEm: new Date(`${dia}T09:00:00-03:00`),
            fimEm: new Date(`${dia}T18:00:00-03:00`),
          },
        ],
      });
    }
    return new Map(ids.map((id) => [id, dias]));
  }
  async idDaConta(_tx: TransacaoBanco, _b: string, contaId: string) {
    return [...profissionais].find(([, p]) => p.contaId === contaId)?.[0];
  }
  async resumir(_tx: TransacaoBanco, _b: string, ids: string[]) {
    return ids.flatMap((id) => {
      const p = profissionais.get(id);
      return p ? [{ id, nome: p.nome }] : [];
    });
  }
}

class ClientesEmMemoria extends ClientesDaBarbearia {
  async travarAtivo(_tx: TransacaoBanco, _b: string, id: string): Promise<boolean> {
    return clientes.get(id)?.ativo === true;
  }
  async estaAtivo(_tx: TransacaoBanco, _b: string, id: string): Promise<boolean> {
    return clientes.get(id)?.ativo === true;
  }
  async idDaConta(_tx: TransacaoBanco, _b: string, contaId: string) {
    return [...clientes].find(([, c]) => c.contaId === contaId)?.[0];
  }
  async resumir(_tx: TransacaoBanco, _b: string, ids: string[]) {
    return ids.flatMap((id) => {
      const c = clientes.get(id);
      return c ? [{ id, nome: c.nome }] : [];
    });
  }
}

class ServicosEmMemoria extends ServicosDaBarbearia {
  async travarAtivos(_tx: TransacaoBanco, _b: string, ids: string[]): Promise<string[]> {
    return ids.filter((id) => servicos.get(id)?.ativo === true);
  }
  async travarParaAgendar(_tx: TransacaoBanco, _b: string, ids: string[]) {
    return ids.flatMap((id) => {
      const s = servicos.get(id);
      if (!s || !s.ativo) return [];
      return [
        {
          id: s.id,
          nome: s.nome,
          precoCentavos: s.precoCentavos,
          duracaoMinutos: s.duracaoMinutos,
          tempoAdicionalMinutos: s.tempoAdicionalMinutos,
        },
      ];
    });
  }
  async lerParaConsulta(_tx: TransacaoBanco, _b: string, ids: string[]) {
    return ids.flatMap((id) => {
      const s = servicos.get(id);
      if (!s || !s.ativo) return [];
      const { duracaoMinutos, tempoAdicionalMinutos } = s;
      return [{ id, duracaoMinutos, tempoAdicionalMinutos, intervaloInicioMinutos: 60 }];
    });
  }
  async resumir(_tx: TransacaoBanco, _b: string, ids: string[]) {
    return ids.flatMap((id) => {
      const s = servicos.get(id);
      return s ? [{ id, nome: s.nome, ativo: s.ativo }] : [];
    });
  }
}

describe('agendamentos: HTTP (app, sem Docker)', () => {
  let app: INestApplication;
  let origemAnterior: string | undefined;

  beforeAll(async () => {
    origemAnterior = process.env['WEB_ORIGEM'];
    process.env['WEB_ORIGEM'] = ORIGEM_WEB;
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(ExecutorTransacional)
      .useValue({
        comBarbearia: async <T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>) =>
          trabalho({} as TransacaoBanco),
        comConta: async <T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>) =>
          trabalho({} as TransacaoBanco),
        semBarbearia: async <T>(trabalho: (tx: TransacaoBanco) => Promise<T>) =>
          trabalho({} as TransacaoBanco),
      })
      .overrideProvider(Relogio)
      .useValue(new RelogioFixo(AGORA))
      .overrideProvider(ConsultarFusoDaBarbearia)
      .useValue({ executar: async () => 'America/Sao_Paulo' })
      .overrideProvider(VerificadorAcesso)
      .useValue({
        verificar: async (token: string) => {
          const contaId = CONTAS[token];
          return contaId
            ? { contaId, sessaoId: 'sessao-ficticia', expiraEm: new Date('2999-01-01') }
            : undefined;
        },
      })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async (contaId: string, barbeariaId: string) => {
          const vinculo = VINCULOS[contaId];
          return vinculo && vinculo.barbearia === barbeariaId
            ? { vinculoId: `v-${contaId}`, barbeariaId, papel: vinculo.papel }
            : undefined;
        },
      })
      .overrideProvider(RepositorioAgendamento)
      .useValue(new RepositorioEmMemoria())
      .overrideProvider(ProfissionaisDaBarbearia)
      .useValue(new ProfissionaisEmMemoria())
      .overrideProvider(ClientesDaBarbearia)
      .useValue(new ClientesEmMemoria())
      .overrideProvider(ServicosDaBarbearia)
      .useValue(new ServicosEmMemoria())
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (origemAnterior === undefined) delete process.env['WEB_ORIGEM'];
    else process.env['WEB_ORIGEM'] = origemAnterior;
  });

  beforeEach(() => {
    reiniciar();
  });

  const TOKEN = {
    admin: 'token-admin',
    cliente: 'token-cliente',
    cliente2: 'token-cliente2',
    barbeiro: 'token-barbeiro',
  };

  function corpo(parcial: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      profissionalId: PROFISSIONAL_1,
      servicoIds: [SERVICO_CORTE],
      inicio: DIA_10H_SP,
      ...parcial,
    };
  }

  function criar(token: string, body: Record<string, unknown>, chave?: string) {
    const req = request(app.getHttpServer())
      .post('/v1/agendamentos')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Barbearia', BARBEARIA_A);
    if (chave !== undefined) req.set('Idempotency-Key', chave);
    return req.send(body);
  }

  async function criarAdmin(parcial: Record<string, unknown> = {}) {
    const r = await criar(TOKEN.admin, corpo({ clienteId: CLIENTE_1, ...parcial }));
    expect(r.status).toBe(201);
    return r.body as Record<string, unknown>;
  }

  describe('criação: 201, formato por papel e cabeçalhos', () => {
    it('administrador: 201, chaves exatas, cliente com id, histórico com ator, sem motivo', async () => {
      const r = await criar(
        TOKEN.admin,
        corpo({ clienteId: CLIENTE_1, observacoes: 'Observação fictícia' }),
      );
      expect(r.status).toBe(201);
      expect(r.headers['cache-control']).toBe('no-store');
      expect(Object.keys(r.body).sort()).toEqual(
        [
          'atualizadoEm',
          'cliente',
          'criadoEm',
          'fim',
          'historico',
          'id',
          'inicio',
          'itens',
          'motivoCancelamento',
          'observacoes',
          'origem',
          'profissional',
          'status',
        ].sort(),
      );
      expect(r.body.cliente).toEqual({ id: CLIENTE_1, nome: 'Cliente Um' });
      expect(r.body.profissional).toEqual({ id: PROFISSIONAL_1, nome: 'Profissional Um' });
      expect(r.body.inicio).toBe('2027-01-11T13:00:00.000Z');
      expect(r.body.fim).toBe('2027-01-11T13:30:00.000Z');
      expect(r.body.status).toBe('agendado');
      expect(r.body.origem).toBe('administrador');
      expect(r.body.motivoCancelamento).toBeNull();
      expect(r.body.itens).toEqual([
        {
          servicoId: SERVICO_CORTE,
          nome: 'Corte',
          precoCentavos: 3000,
          duracaoMinutos: 30,
          tempoAdicionalMinutos: 0,
        },
      ]);
      const [mudanca] = r.body.historico as Record<string, unknown>[];
      expect(Object.keys(mudanca ?? {}).sort()).toEqual([
        'atorContaId',
        'atorPapel',
        'ocorridoEm',
        'statusAnterior',
        'statusNovo',
      ]);
      expect(mudanca?.['statusAnterior']).toBeNull();
    });

    it('cliente: sem clienteId, cliente só com nome, histórico sem ator e sem id do cliente', async () => {
      const r = await criar(TOKEN.cliente, corpo());
      expect(r.status).toBe(201);
      expect(r.body.cliente).toEqual({ nome: 'Cliente Um' });
      expect(r.body.origem).toBe('cliente');
      const [mudanca] = r.body.historico as Record<string, unknown>[];
      expect(Object.keys(mudanca ?? {}).sort()).toEqual([
        'ocorridoEm',
        'statusAnterior',
        'statusNovo',
      ]);
      expect(r.body).not.toHaveProperty('motivoCancelamento');
    });

    it('a mesma Idempotency-Key devolve o mesmo id e não cria outro registro', async () => {
      const primeira = await criar(TOKEN.admin, corpo({ clienteId: CLIENTE_1 }), 'chave-app-0011');
      const segunda = await criar(TOKEN.admin, corpo({ clienteId: CLIENTE_1 }), 'chave-app-0011');
      expect(segunda.status).toBe(201);
      expect(segunda.body.id).toBe(primeira.body.id);
      expect(estado.agendamentos).toHaveLength(1);
    });

    it('a mesma chave com outro conteúdo é 422 com a mensagem própria', async () => {
      await criar(TOKEN.admin, corpo({ clienteId: CLIENTE_1 }), 'chave-app-0012');
      const r = await criar(
        TOKEN.admin,
        corpo({ clienteId: CLIENTE_1, inicio: '2027-01-11T11:00:00-03:00' }),
        'chave-app-0012',
      );
      expect(r.status).toBe(422);
      expect(r.body.detail).toBe('Esta Idempotency-Key já foi usada com outro conteúdo.');
    });
  });

  describe('400 x 422 x 409 e 403 / 401', () => {
    it.each([
      ['sem profissionalId', { profissionalId: undefined }],
      ['servicoIds vazio', { servicoIds: [] }],
      ['servicoIds repetido', { servicoIds: [SERVICO_CORTE, SERVICO_CORTE] }],
      ['profissionalId não é UUID', { profissionalId: 'nao-uuid' }],
      ['inicio sem fuso', { inicio: '2027-01-11T10:00:00' }],
      ['inicio com segundos', { inicio: '2027-01-11T10:00:30-03:00' }],
      ['inicio com data impossível', { inicio: '2027-02-30T10:00:00-03:00' }],
      ['observacoes número', { observacoes: 12 }],
    ])('400: %s', async (_nome, parcial) => {
      const r = await criar(TOKEN.admin, { ...corpo({ clienteId: CLIENTE_1 }), ...parcial });
      expect(r.status).toBe(400);
    });

    it('400: Idempotency-Key curta', async () => {
      const r = await criar(TOKEN.admin, corpo({ clienteId: CLIENTE_1 }), 'curta');
      expect(r.status).toBe(400);
    });

    it('422: observações de 301 caracteres, sem ecoar o texto', async () => {
      const longo = 'x'.repeat(301);
      const r = await criar(TOKEN.admin, corpo({ clienteId: CLIENTE_1, observacoes: longo }));
      expect(r.status).toBe(422);
      expect(JSON.stringify(r.body)).not.toContain(longo);
    });

    it('422: horário no passado', async () => {
      const r = await criar(
        TOKEN.admin,
        corpo({ clienteId: CLIENTE_1, inicio: '2026-12-22T08:00:00-03:00' }),
      );
      expect(r.status).toBe(422);
      expect(r.body.detail).toBe('O horário precisa ser no futuro.');
    });

    it('409: sobreposição com a mensagem fixa, sem dado do outro agendamento', async () => {
      const outro = await criarAdmin({ observacoes: SENTINELA_OBS });
      const r = await criar(
        TOKEN.admin,
        corpo({ clienteId: CLIENTE_2, inicio: '2027-01-11T10:15:00-03:00' }),
      );
      expect(r.status).toBe(409);
      expect(r.body.detail).toBe('Este horário não está mais disponível.');
      expect(JSON.stringify(r.body)).not.toContain(String(outro.id));
      expect(JSON.stringify(r.body)).not.toContain(SENTINELA_OBS);
    });

    it('barbeiro não cria: 403', async () => {
      const r = await criar(TOKEN.barbeiro, corpo({ clienteId: CLIENTE_1 }));
      expect(r.status).toBe(403);
    });

    it('cliente não agenda para outro cliente: 403', async () => {
      const r = await criar(TOKEN.cliente, corpo({ clienteId: CLIENTE_2 }));
      expect(r.status).toBe(403);
    });

    it('sem token: 401; sem X-Barbearia: 400', async () => {
      const semToken = await request(app.getHttpServer())
        .post('/v1/agendamentos')
        .set('X-Barbearia', BARBEARIA_A)
        .send(corpo());
      expect(semToken.status).toBe(401);
      const semBarbearia = await request(app.getHttpServer())
        .post('/v1/agendamentos')
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .send(corpo({ clienteId: CLIENTE_1 }));
      expect(semBarbearia.status).toBe(400);
    });

    it('outra barbearia (sem vínculo) no POST: a guarda nega antes do caso de uso (403)', async () => {
      const r = await request(app.getHttpServer())
        .post('/v1/agendamentos')
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_B)
        .send(corpo({ clienteId: CLIENTE_1 }));
      expect(r.status).toBe(403);
    });
  });

  describe('cancelamento, consulta e listagem por papel', () => {
    it('cancelar: administrador grava motivo (aparece só para ele); cliente com motivo é 422', async () => {
      const criado = await criarAdmin({ observacoes: SENTINELA_OBS });
      const id = String(criado.id);
      const comoCliente = await request(app.getHttpServer())
        .post(`/v1/agendamentos/${id}/cancelar`)
        .set('Authorization', `Bearer ${TOKEN.cliente}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({ motivo: SENTINELA_MOTIVO });
      expect(comoCliente.status).toBe(422);
      expect(JSON.stringify(comoCliente.body)).not.toContain(SENTINELA_MOTIVO);

      const comoAdmin = await request(app.getHttpServer())
        .post(`/v1/agendamentos/${id}/cancelar`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({ motivo: SENTINELA_MOTIVO });
      expect(comoAdmin.status).toBe(200);
      expect(comoAdmin.headers['cache-control']).toBe('no-store');
      expect(comoAdmin.body.motivoCancelamento).toBe(SENTINELA_MOTIVO);
      expect(comoAdmin.body.historico).toHaveLength(2);
    });

    it('cancelar de novo: 200, sem histórico novo', async () => {
      const criado = await criarAdmin();
      const url = `/v1/agendamentos/${String(criado.id)}/cancelar`;
      await request(app.getHttpServer())
        .post(url)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({});
      const repetido = await request(app.getHttpServer())
        .post(url)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({});
      expect(repetido.status).toBe(200);
      expect(repetido.body.historico).toHaveLength(2);
    });

    it('cancelar agendamento alheio pelo cliente: 403; barbeiro: 403', async () => {
      const criado = await criarAdmin({ clienteId: CLIENTE_2 });
      const url = `/v1/agendamentos/${String(criado.id)}/cancelar`;
      const alheio = await request(app.getHttpServer())
        .post(url)
        .set('Authorization', `Bearer ${TOKEN.cliente}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({});
      expect(alheio.status).toBe(403);
      const barbeiro = await request(app.getHttpServer())
        .post(url)
        .set('Authorization', `Bearer ${TOKEN.barbeiro}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({});
      expect(barbeiro.status).toBe(403);
    });

    it('sem vínculo na barbearia do cabeçalho: consulta e cancelamento são 403 (guarda, ADR 0026)', async () => {
      const criado = await criarAdmin();
      const consulta = await request(app.getHttpServer())
        .get(`/v1/agendamentos/${String(criado.id)}`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_B);
      expect(consulta.status).toBe(403);
      const cancelamento = await request(app.getHttpServer())
        .post(`/v1/agendamentos/${String(criado.id)}/cancelar`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_B)
        .send({});
      expect(cancelamento.status).toBe(403);
    });

    it('própria barbearia pedindo agendamento de outra: consulta e cancelamento são 404, e nada muda', async () => {
      estado.agendamentos.push({
        id: AGENDAMENTO_DE_B,
        barbeariaId: BARBEARIA_B,
        clienteId: CLIENTE_1,
        profissionalId: PROFISSIONAL_1,
        inicio: new Date('2027-01-11T13:00:00Z'),
        fim: new Date('2027-01-11T13:30:00Z'),
        status: 'agendado',
        origem: 'administrador',
        observacoes: null,
        motivoCancelamento: null,
        criadoEm: AGORA,
        atualizadoEm: AGORA,
        itens: [],
        historico: [],
      });
      const consulta = await request(app.getHttpServer())
        .get(`/v1/agendamentos/${AGENDAMENTO_DE_B}`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(consulta.status).toBe(404);
      const cancelamento = await request(app.getHttpServer())
        .post(`/v1/agendamentos/${AGENDAMENTO_DE_B}/cancelar`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A)
        .send({});
      expect(cancelamento.status).toBe(404);
      expect(estado.agendamentos.find((a) => a.id === AGENDAMENTO_DE_B)?.status).toBe('agendado');
    });

    it('consulta: cliente alheio e id inexistente são 404; barbeiro vê o seu sem cliente.id', async () => {
      const criado = await criarAdmin({
        clienteId: CLIENTE_2,
        profissionalId: PROFISSIONAL_2,
        observacoes: SENTINELA_OBS,
      });
      const url = `/v1/agendamentos/${String(criado.id)}`;
      const alheio = await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${TOKEN.cliente}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(alheio.status).toBe(404);
      const inexistente = await request(app.getHttpServer())
        .get(`/v1/agendamentos/${INEXISTENTE}`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(inexistente.status).toBe(404);
      const doBarbeiro = await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${TOKEN.barbeiro}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(doBarbeiro.status).toBe(404);
      const doAdmin = await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(doAdmin.status).toBe(200);
      expect(doAdmin.body.cliente.id).toBe(CLIENTE_2);
      expect(doAdmin.body.observacoes).toBe(SENTINELA_OBS);
    });

    it('lista: cliente vê só os seus, sem observações, motivo ou histórico; barbeiro vê só os dele', async () => {
      await criarAdmin({ clienteId: CLIENTE_1, observacoes: SENTINELA_OBS });
      await criarAdmin({
        clienteId: CLIENTE_2,
        profissionalId: PROFISSIONAL_2,
        inicio: '2027-01-11T14:00:00-03:00',
      });
      const doCliente = await request(app.getHttpServer())
        .get('/v1/agendamentos')
        .set('Authorization', `Bearer ${TOKEN.cliente}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(doCliente.status).toBe(200);
      expect(doCliente.headers['cache-control']).toBe('no-store');
      expect(doCliente.body.total).toBe(1);
      const [item] = doCliente.body.itens as Record<string, unknown>[];
      expect(Object.keys(item ?? {}).sort()).toEqual([
        'atualizadoEm',
        'cliente',
        'criadoEm',
        'fim',
        'id',
        'inicio',
        'itens',
        'origem',
        'profissional',
        'status',
      ]);
      expect(item?.['cliente']).toEqual({ nome: 'Cliente Um' });
      expect(JSON.stringify(doCliente.body)).not.toContain(SENTINELA_OBS);
      const doBarbeiro = await request(app.getHttpServer())
        .get('/v1/agendamentos')
        .set('Authorization', `Bearer ${TOKEN.barbeiro}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(doBarbeiro.body.total).toBe(1);
      const doAdmin = await request(app.getHttpServer())
        .get('/v1/agendamentos')
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(doAdmin.body.total).toBe(2);
      expect(doAdmin.body.itens[0]?.cliente).toHaveProperty('id');
    });

    it.each([
      ['status repetido', 'status=agendado&status=confirmado'],
      ['status inexistente', 'status=foo'],
      ['status com vírgula sobrando', 'status=agendado,'],
      ['de impossível', 'de=2027-02-30'],
      ['ate malformada', 'ate=11/01/2027'],
      ['ordenar inválido', 'ordenar=cliente'],
      ['pagina zero', 'pagina=0'],
      ['tamanho acima do máximo', 'tamanho=101'],
      ['profissionalId inválido', 'profissionalId=nao-uuid'],
    ])('lista 400: %s', async (_nome, query) => {
      const r = await request(app.getHttpServer())
        .get(`/v1/agendamentos?${query}`)
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(r.status).toBe(400);
    });

    it('lista: status separados por vírgula são aceitos', async () => {
      await criarAdmin();
      const r = await request(app.getHttpServer())
        .get('/v1/agendamentos?status=agendado,confirmado&ordenar=-inicio')
        .set('Authorization', `Bearer ${TOKEN.admin}`)
        .set('X-Barbearia', BARBEARIA_A);
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(1);
    });
  });

  describe('horários disponíveis (spec 0012)', () => {
    const consultar = (token: string, consulta: string) =>
      request(app.getHttpServer())
        .get(`/v1/agendamentos/horarios-disponiveis${consulta}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Barbearia', BARBEARIA_A);
    const base = `?data=2027-01-11&servicoIds=${SERVICO_CORTE}&profissionalId=${PROFISSIONAL_1}`;

    it('devolve início em UTC e hora local, sem cache, para os três papéis', async () => {
      for (const token of [TOKEN.admin, TOKEN.cliente, TOKEN.barbeiro]) {
        const r = await consultar(token, base);
        expect(r.status).toBe(200);
        expect(r.headers['cache-control']).toBe('no-store');
        expect(r.body).toMatchObject({
          data: '2027-01-11',
          fuso: 'America/Sao_Paulo',
          proximoDiaDisponivel: null,
        });
        expect(r.body.inicios[0]).toEqual({ inicio: '2027-01-11T12:00:00.000Z', hora: '09:00' });
        expect(r.body.inicios).toHaveLength(9);
      }
    });

    it.each([
      [
        'data impossível',
        `?data=2027-02-30&servicoIds=${SERVICO_CORTE}&profissionalId=qualquer`,
        'data',
      ],
      ['sem serviços', '?data=2027-01-11&profissionalId=qualquer', 'servicoIds'],
      [
        'serviços repetidos',
        `?data=2027-01-11&servicoIds=${SERVICO_CORTE},${SERVICO_CORTE}&profissionalId=qualquer`,
        'servicoIds',
      ],
      [
        'parâmetro repetido',
        `?data=2027-01-11&servicoIds=${SERVICO_CORTE}&servicoIds=${SERVICO_BARBA}&profissionalId=qualquer`,
        'servicoIds',
      ],
      ['sem profissional', `?data=2027-01-11&servicoIds=${SERVICO_CORTE}`, 'profissionalId'],
      [
        'agendamento inválido',
        `${base}&desconsiderarAgendamentoId=x`,
        'desconsiderarAgendamentoId',
      ],
    ])('400: %s', async (_nome, consulta, campo) => {
      const r = await consultar(TOKEN.admin, consulta);
      expect(r.status).toBe(400);
      expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toContain(campo);
    });

    it('sem `data`, consulta o dia de hoje no fuso da barbearia', async () => {
      for (const token of [TOKEN.admin, TOKEN.cliente]) {
        const r = await consultar(
          token,
          `?servicoIds=${SERVICO_CORTE}&profissionalId=${PROFISSIONAL_1}`,
        );
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({ data: '2027-01-05', fuso: 'America/Sao_Paulo' });
      }
    });

    it('422 da consulta diz o campo: serviço e profissional', async () => {
      const campos = async (consulta: string): Promise<string[]> => {
        const r = await consultar(TOKEN.admin, consulta);
        expect(r.status).toBe(422);
        return (r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo);
      };
      expect(await campos(base.replace(SERVICO_CORTE, INEXISTENTE))).toEqual(['servicoIds']);
      expect(await campos(base.replace(PROFISSIONAL_1, INEXISTENTE))).toEqual(['profissionalId']);
    });

    it('422 para data passada, janela do cliente e serviço inexistente; 404 e 403 ao desconsiderar', async () => {
      const passada = base.replace('2027-01-11', '2027-01-04');
      expect((await consultar(TOKEN.admin, passada)).status).toBe(422);
      const distante = base.replace('2027-01-11', '2027-01-13');
      expect((await consultar(TOKEN.cliente, distante)).status).toBe(422);
      expect((await consultar(TOKEN.admin, distante)).status).toBe(200);
      const semServico = base.replace(SERVICO_CORTE, INEXISTENTE);
      expect((await consultar(TOKEN.admin, semServico)).status).toBe(422);
      const desconsiderar = `${base}&desconsiderarAgendamentoId=${INEXISTENTE}`;
      expect((await consultar(TOKEN.admin, desconsiderar)).status).toBe(404);
      expect((await consultar(TOKEN.barbeiro, desconsiderar)).status).toBe(403);
    });
    it('matriz: cliente tem janela de 7 dias; barbeiro e administrador não; 422 para o cliente, 200 para os outros', async () => {
      const longe = base.replace('2027-01-11', '2027-01-13');
      expect((await consultar(TOKEN.cliente, longe)).status).toBe(422);
      expect((await consultar(TOKEN.barbeiro, longe)).status).toBe(200);
      expect((await consultar(TOKEN.admin, longe)).status).toBe(200);
    });

    it('desconsiderar: o cliente dono vê o horário liberado; o alheio é 403; a resposta não traz o agendamento', async () => {
      const proprio = await criarAdmin({
        clienteId: CLIENTE_1,
        inicio: '2027-01-11T11:00:00-03:00',
      });
      const alheio = await criarAdmin({
        clienteId: CLIENTE_2,
        inicio: '2027-01-11T15:00:00-03:00',
      });
      const semDesconsiderar = await consultar(TOKEN.cliente, base);
      expect(semDesconsiderar.body.inicios.map((i: { hora: string }) => i.hora)).not.toContain(
        '11:00',
      );
      const dono = await consultar(
        TOKEN.cliente,
        `${base}&desconsiderarAgendamentoId=${proprio.id}`,
      );
      expect(dono.status).toBe(200);
      expect(dono.body.inicios.map((i: { hora: string }) => i.hora)).toContain('11:00');
      expect(JSON.stringify(dono.body)).not.toContain(proprio.id as string);
      expect(
        (await consultar(TOKEN.cliente, `${base}&desconsiderarAgendamentoId=${alheio.id}`)).status,
      ).toBe(403);
    });

    it('a resposta só traz data, fuso, inícios (UTC e hora) e próximo dia: sem cliente, profissional, agendamento ou causa', async () => {
      const ocupado = await criarAdmin({ clienteId: CLIENTE_2 });
      // Desconsiderar é só do administrador (o alheio para o cliente é 403, coberto acima).
      const pares: [string, string][] = [
        [TOKEN.admin, `${base}&desconsiderarAgendamentoId=${ocupado.id as string}`],
        [TOKEN.cliente, base],
        [TOKEN.barbeiro, base],
        [TOKEN.admin, `?data=2027-01-11&servicoIds=${SERVICO_CORTE}&profissionalId=qualquer`],
        [TOKEN.cliente, `?data=2027-01-11&servicoIds=${SERVICO_CORTE}&profissionalId=qualquer`],
      ];
      for (const [token, consulta] of pares) {
        const r = await consultar(token, consulta);
        expect(r.status).toBe(200);
        expect(Object.keys(r.body).sort()).toEqual([
          'data',
          'fuso',
          'inicios',
          'proximoDiaDisponivel',
        ]);
        for (const inicio of r.body.inicios as Record<string, unknown>[]) {
          expect(Object.keys(inicio).sort()).toEqual(['hora', 'inicio']);
        }
        const texto = JSON.stringify(r.body);
        for (const sinal of [
          CLIENTE_1,
          CLIENTE_2,
          PROFISSIONAL_1,
          PROFISSIONAL_2,
          ocupado.id as string,
          'Cliente Um',
          'Cliente Dois',
          'Profissional Um',
          'conta-',
        ]) {
          expect(texto).not.toContain(sinal);
        }
      }
    });

    it('barbearia inativa: a guarda nega com 403 antes de qualquer consulta de horários', async () => {
      // A guarda trata barbearia inativa como "sem vínculo" (resolvedor-vinculo.ts): o resolvedor não acha nada.
      const resolvedor = app.get(ResolvedorVinculo);
      const espiao = vi.spyOn(resolvedor, 'resolver').mockResolvedValueOnce(undefined);
      try {
        const r = await consultar(TOKEN.admin, base);
        expect(r.status).toBe(403);
        expect(r.body).not.toHaveProperty('inicios');
      } finally {
        espiao.mockRestore();
      }
    });
  });

  describe('CORS, erro 500 e sentinelas', () => {
    it('preflight de criação aceita o cabeçalho Idempotency-Key da origem da web', async () => {
      const r = await request(app.getHttpServer())
        .options('/v1/agendamentos')
        .set('Origin', ORIGEM_WEB)
        .set('Access-Control-Request-Method', 'POST')
        .set(
          'Access-Control-Request-Headers',
          'authorization,x-barbearia,idempotency-key,content-type',
        );
      expect(r.status).toBeLessThan(300);
      expect(r.headers['access-control-allow-origin']).toBe(ORIGEM_WEB);
      expect(String(r.headers['access-control-allow-headers']).toLowerCase()).toContain(
        'idempotency-key',
      );
    });

    it('origem desconhecida não recebe cabeçalho CORS', async () => {
      const r = await request(app.getHttpServer())
        .options('/v1/agendamentos')
        .set('Origin', 'http://outra.exemplo.invalid')
        .set('Access-Control-Request-Method', 'POST');
      expect(r.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('erro inesperado (500) não ecoa o texto do erro nem o corpo, e o log não traz o sentinela', async () => {
      const escritas: string[] = [];
      const espiao = vi
        .spyOn(process.stdout, 'write')
        .mockImplementation((trecho: string | Uint8Array) => {
          escritas.push(String(trecho));
          return true;
        });
      const errosConsole: unknown[] = [];
      const espiaConsole = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
        errosConsole.push(args);
      });
      estado.falharAoInserir = new Error(`falha simulada ${SENTINELA_ERRO} ${SENTINELA_OBS}`);
      try {
        const r = await criar(
          TOKEN.admin,
          corpo({ clienteId: CLIENTE_1, observacoes: SENTINELA_OBS }),
        );
        expect(r.status).toBe(500);
        expect(JSON.stringify(r.body)).not.toContain(SENTINELA_ERRO);
        expect(JSON.stringify(r.body)).not.toContain(SENTINELA_OBS);
        const todoLog = escritas.join('') + JSON.stringify(errosConsole);
        expect(todoLog).not.toContain(SENTINELA_ERRO);
        expect(todoLog).not.toContain(SENTINELA_OBS);
      } finally {
        espiao.mockRestore();
        espiaConsole.mockRestore();
      }
    });

    it('sentinela de observações não sai na lista de quem não é administrador, nem em 403', async () => {
      await criarAdmin({ observacoes: SENTINELA_OBS });
      const r = await criar(
        TOKEN.barbeiro,
        corpo({ clienteId: CLIENTE_1, observacoes: SENTINELA_OBS }),
      );
      expect(r.status).toBe(403);
      expect(JSON.stringify(r.body)).not.toContain(SENTINELA_OBS);
    });
  });
});
