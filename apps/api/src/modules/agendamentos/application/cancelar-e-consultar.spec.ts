import { beforeEach, describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { PublicadorEventos, type EventoDominio } from '../../../shared/eventos.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import { CancelarAgendamento } from './cancelar-agendamento.js';
import { ConsultarAgendamento, ListarAgendamentos } from './consultar-agendamentos.js';
import {
  AgendamentoNaoEncontradoError,
  AgendamentoNaoPermitidoError,
  RegraVioladaError,
} from './erros.js';
import type {
  Agendamento,
  AuditoriaAgendamento,
  Cancelamento,
  RecorteDeAgendamentos,
  RepositorioAgendamento,
} from './portas.js';
import { VisaoDeAgendamentos } from './visao.js';

const B = '11111111-1111-4111-8111-111111111111';
const ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const CLIENTE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROFISSIONAL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONTA = '99999999-9999-4999-8999-999999999999';
const AGORA = new Date('2027-01-10T12:00:00.000Z');

let registro: Agendamento;
let conta: { cliente: string | undefined; profissional: string | undefined };
let passos: string[];
let publicados: EventoDominio[];
let auditorias: AuditoriaAgendamento[];
let recorte: RecorteDeAgendamentos | undefined;

const repositorio = {
  async travar(_tx: TransacaoBanco, _b: string, id: string) {
    passos.push('travar');
    return id === ID ? registro : undefined;
  },
  async buscar(_tx: TransacaoBanco, _b: string, id: string) {
    return id === ID ? registro : undefined;
  },
  async cancelar(_tx: TransacaoBanco, _b: string, _id: string, c: Cancelamento) {
    passos.push('cancelar');
    registro = {
      ...registro,
      status: 'cancelado',
      motivoCancelamento: c.motivo,
      historico: [...registro.historico, c.mudanca],
    };
  },
  async registrarEvento() {
    passos.push('evento');
  },
  async auditar(_tx: TransacaoBanco, _b: string, a: AuditoriaAgendamento) {
    passos.push('auditar');
    auditorias.push(a);
  },
  async listar(_tx: TransacaoBanco, _b: string, r: RecorteDeAgendamentos) {
    recorte = r;
    return { itens: [registro], total: 1 };
  },
} as Partial<RepositorioAgendamento> as RepositorioAgendamento;

const profissionais = {
  async idDaConta() {
    return conta.profissional;
  },
  async resumir() {
    return [{ id: PROFISSIONAL, nome: 'Profissional Fictício' }];
  },
} as Partial<ProfissionaisDaBarbearia> as ProfissionaisDaBarbearia;

const clientes = {
  async idDaConta() {
    return conta.cliente;
  },
  async resumir() {
    return [{ id: CLIENTE, nome: 'Cliente Fictício' }];
  },
} as Partial<ClientesDaBarbearia> as ClientesDaBarbearia;

class Publicador extends PublicadorEventos {
  assinar(): void {}
  async publicar<E extends EventoDominio>(evento: E) {
    passos.push('publicar');
    publicados.push(evento);
  }
}

const executor = {
  async comBarbearia<T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>) {
    const resultado = await trabalho({} as TransacaoBanco);
    passos.push('commit');
    return resultado;
  },
} as ExecutorTransacional;

const visao = new VisaoDeAgendamentos(profissionais, clientes);
const relogio = new RelogioFixo(AGORA);
const cancelar = new CancelarAgendamento(
  executor,
  repositorio,
  clientes,
  visao,
  new Publicador(),
  relogio,
);
const consultar = new ConsultarAgendamento(executor, repositorio, profissionais, clientes, visao);
const fusos = { executar: async () => 'America/Sao_Paulo' } as Partial<ConsultarFusoDaBarbearia>;
const listar = new ListarAgendamentos(
  executor,
  repositorio,
  profissionais,
  clientes,
  visao,
  fusos as ConsultarFusoDaBarbearia,
);

beforeEach(() => {
  passos = [];
  publicados = [];
  auditorias = [];
  recorte = undefined;
  conta = { cliente: CLIENTE, profissional: PROFISSIONAL };
  registro = {
    id: ID,
    clienteId: CLIENTE,
    profissionalId: PROFISSIONAL,
    inicio: new Date('2027-01-11T12:00:00Z'),
    fim: new Date('2027-01-11T12:30:00Z'),
    status: 'agendado',
    origem: 'administrador',
    observacoes: 'Texto fictício',
    motivoCancelamento: null,
    criadoEm: AGORA,
    atualizadoEm: AGORA,
    itens: [],
    historico: [],
  };
});

const pedido = (papel: Papel = 'administrador', motivo?: unknown, id = ID) => ({
  barbeariaId: B,
  contaId: CONTA,
  papel,
  id,
  motivo,
});

describe('CancelarAgendamento', () => {
  it('trava, grava evento e auditoria do administrador e publica só após o commit', async () => {
    const detalhe = await cancelar.executar(pedido('administrador', 'Motivo fictício'));
    expect(detalhe).toMatchObject({ status: 'cancelado', motivoCancelamento: 'Motivo fictício' });
    expect(passos).toEqual(['travar', 'cancelar', 'evento', 'auditar', 'commit', 'publicar']);
    expect(publicados[0]).toMatchObject({
      nome: 'AgendamentoCancelado',
      tenantId: B,
      agendamentoId: ID,
      atorPapel: 'administrador',
    });
    expect(JSON.stringify([publicados, auditorias])).not.toContain('fictício');
    expect(auditorias[0]).toMatchObject({ acao: 'agendamento.cancelado', agendamentoId: ID });
  });

  it('o dono cancela sem auditoria e sem ver o motivo', async () => {
    const detalhe = await cancelar.executar(pedido('cliente'));
    expect(detalhe).not.toHaveProperty('motivoCancelamento');
    expect(passos).not.toContain('auditar');
    expect(publicados).toHaveLength(1);
  });

  it('repetir não grava histórico, evento, auditoria nem publica', async () => {
    registro.status = 'cancelado';
    await cancelar.executar(pedido());
    expect(passos).toEqual(['travar', 'commit']);
  });

  it('inexistente é 404 e de outro cliente é 403', async () => {
    await expect(cancelar.executar(pedido('administrador', undefined, 'x'))).rejects.toThrow(
      AgendamentoNaoEncontradoError,
    );
    conta.cliente = undefined;
    await expect(cancelar.executar(pedido('cliente'))).rejects.toThrow(
      AgendamentoNaoPermitidoError,
    );
  });

  it('lê o relógio depois da trava', async () => {
    relogio.definir(registro.inicio);
    await expect(cancelar.executar(pedido())).rejects.toThrow(RegraVioladaError);
    relogio.definir(AGORA);
  });
});

describe('ConsultarAgendamento', () => {
  const ler = (papel: Papel) => consultar.executar(B, CONTA, papel, ID);

  it('o barbeiro vê o seu, só com o nome do cliente e sem motivo nem ator', async () => {
    const detalhe = await ler('barbeiro');
    expect(detalhe.cliente).toEqual({ nome: 'Cliente Fictício' });
    expect(detalhe).not.toHaveProperty('motivoCancelamento');
    expect(detalhe.observacoes).toBe('Texto fictício');
  });

  it.each(['barbeiro', 'cliente'] as const)('para o %s, o alheio é 404', async (papel) => {
    conta = { cliente: undefined, profissional: undefined };
    await expect(ler(papel)).rejects.toThrow(AgendamentoNaoEncontradoError);
  });
});

describe('ListarAgendamentos', () => {
  const consulta = { pagina: 1, tamanho: 20, direcao: 'asc' } as const;
  const listarComo = (papel: Papel, filtros = {}) =>
    listar.executar(B, CONTA, papel, { ...consulta, ...filtros });

  it('a lista não traz observações, motivo nem histórico', async () => {
    const pagina = await listarComo('administrador');
    expect(Object.keys(pagina.itens[0]!).sort()).toEqual([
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
    expect(pagina).toMatchObject({ pagina: 1, tamanho: 20, total: 1 });
  });

  it('o dia é inclusivo e vale no fuso da barbearia', async () => {
    await listarComo('administrador', { de: '2027-01-11', ate: '2027-01-11' });
    expect(recorte).toMatchObject({
      inicioDe: new Date('2027-01-11T03:00:00Z'),
      inicioAntesDe: new Date('2027-01-12T03:00:00Z'),
    });
  });

  it('o escopo do papel é somado aos filtros, sem substituí-los', async () => {
    await listarComo('cliente', { clienteId: ID });
    expect(recorte).toMatchObject({ clienteId: ID, escopo: { clienteId: CLIENTE } });
    await listarComo('barbeiro');
    expect(recorte).toMatchObject({ escopo: { profissionalId: PROFISSIONAL } });
  });

  it('barbeiro sem profissional recebe lista vazia sem consultar', async () => {
    conta.profissional = undefined;
    expect(await listarComo('barbeiro')).toMatchObject({ itens: [], total: 0 });
    expect(recorte).toBeUndefined();
  });
});
