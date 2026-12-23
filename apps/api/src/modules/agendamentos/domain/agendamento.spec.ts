import { describe, expect, it } from 'vitest';
import { calcularFim, lerPedidoDeCriacao, type EntradaAgendamento } from './agendamento.js';
import { DadosAgendamentoInvalidosError, RegraVioladaError } from './erros.js';

const PROFISSIONAL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLIENTE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CORTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BARBA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function entrada(parcial: Partial<EntradaAgendamento> = {}): EntradaAgendamento {
  return {
    clienteId: CLIENTE,
    profissionalId: PROFISSIONAL,
    servicoIds: [CORTE, BARBA],
    inicio: '2027-01-11T10:00:00-03:00',
    observacoes: undefined,
    chave: undefined,
    ...parcial,
  };
}

function capturar(executar: () => unknown): unknown {
  try {
    executar();
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava erro');
}

const camposInvalidos = (parcial: Partial<EntradaAgendamento>): string[] => {
  const erro = capturar(() => lerPedidoDeCriacao(entrada(parcial), 'administrador'));
  expect(erro).toBeInstanceOf(DadosAgendamentoInvalidosError);
  return (erro as DadosAgendamentoInvalidosError).erros.map((e) => e.campo);
};

describe('lerPedidoDeCriacao', () => {
  it('normaliza identificadores, instante e observações', () => {
    const pedido = lerPedidoDeCriacao(
      entrada({ profissionalId: PROFISSIONAL.toUpperCase(), observacoes: '  Fictícia  ' }),
      'administrador',
    );
    expect(pedido).toEqual({
      clienteId: CLIENTE,
      profissionalId: PROFISSIONAL,
      servicoIds: [CORTE, BARBA],
      inicio: new Date('2027-01-11T13:00:00.000Z'),
      observacoes: 'Fictícia',
    });
  });

  it('trata observações vazias e nulas como ausentes e mantém a chave', () => {
    const pedido = lerPedidoDeCriacao(
      entrada({ observacoes: '   ', chave: 'chave-ficticia-1', inicio: '2027-01-11T13:00Z' }),
      'administrador',
    );
    expect(pedido.observacoes).toBeNull();
    expect(pedido.chave).toBe('chave-ficticia-1');
    expect(pedido.inicio).toEqual(new Date('2027-01-11T13:00:00Z'));
  });

  it('dispensa clienteId só do cliente', () => {
    expect(camposInvalidos({ clienteId: undefined })).toEqual(['clienteId']);
    expect(
      lerPedidoDeCriacao(entrada({ clienteId: undefined }), 'cliente').clienteId,
    ).toBeUndefined();
  });

  it.each([
    ['profissionalId', { profissionalId: 'x' }],
    ['profissionalId', { profissionalId: undefined }],
    ['clienteId', { clienteId: 7 }],
    ['servicoIds', { servicoIds: undefined }],
    ['servicoIds', { servicoIds: [] }],
    ['servicoIds', { servicoIds: ['x'] }],
    ['servicoIds', { servicoIds: [CORTE, CORTE.toUpperCase()] }],
    ['servicoIds', { servicoIds: Array.from({ length: 21 }, () => CORTE) }],
    ['inicio', { inicio: undefined }],
    ['inicio', { inicio: '2027-01-11T10:00:00' }],
    ['inicio', { inicio: '2027-01-11' }],
    ['inicio', { inicio: '2027-02-30T10:00:00Z' }],
    ['inicio', { inicio: '2027-01-11T24:00:00Z' }],
    ['inicio', { inicio: '2027-01-11T10:00:30Z' }],
    ['inicio', { inicio: '2027-01-11T10:00:00.500Z' }],
    ['inicio', { inicio: '2027-01-11T10:00:00+25:00' }],
    ['observacoes', { observacoes: 7 }],
    ['observacoes', { observacoes: 'a\u0000b' }],
    ['Idempotency-Key', { chave: 'curta' }],
    ['Idempotency-Key', { chave: 'com espaco no meio' }],
    ['Idempotency-Key', { chave: 'a'.repeat(65) }],
  ])('recusa %s malformado (400)', (campo, parcial) => {
    expect(camposInvalidos(parcial)).toEqual([campo]);
  });

  it('aceita observações de 300 caracteres (com quebra de linha) e recusa 301 com 422', () => {
    const limite = `${'a'.repeat(298)}\n✂`;
    expect(lerPedidoDeCriacao(entrada({ observacoes: limite }), 'administrador').observacoes).toBe(
      limite,
    );
    const erro = capturar(() =>
      lerPedidoDeCriacao(entrada({ observacoes: 'a'.repeat(301) }), 'administrador'),
    );
    expect(erro).toBeInstanceOf(RegraVioladaError);
    expect((erro as RegraVioladaError).erros.map((e) => e.campo)).toEqual(['observacoes']);
  });

  it('nunca repete o texto das observações no erro', () => {
    const erro = capturar(() =>
      lerPedidoDeCriacao(entrada({ observacoes: 'sentinela'.repeat(40) }), 'administrador'),
    ) as RegraVioladaError;
    expect(JSON.stringify([erro.message, erro.erros])).not.toContain('sentinela');
  });
});

describe('calcularFim', () => {
  const inicio = new Date('2027-01-11T10:00:00Z');

  it('soma as durações e aplica o maior tempo adicional uma vez (R3)', () => {
    expect(
      calcularFim(inicio, [
        { duracaoMinutos: 30, tempoAdicionalMinutos: 10 },
        { duracaoMinutos: 20, tempoAdicionalMinutos: 5 },
      ]),
    ).toEqual(new Date('2027-01-11T11:00:00Z'));
  });

  it('sem tempo adicional, é a soma das durações', () => {
    expect(calcularFim(inicio, [{ duracaoMinutos: 45, tempoAdicionalMinutos: 0 }])).toEqual(
      new Date('2027-01-11T10:45:00Z'),
    );
  });
});
