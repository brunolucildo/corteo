import { describe, expect, it } from 'vitest';
import { STATUS_AGENDAMENTO } from './agendamento.js';
import { avaliarCancelamento, lerMotivo } from './cancelamento.js';
import {
  AgendamentoNaoPermitidoError,
  DadosAgendamentoInvalidosError,
  RegraVioladaError,
} from './erros.js';

const INICIO = new Date('2027-01-11T10:00:00Z');
const antes = (minutos: number) => new Date(INICIO.getTime() - minutos * 60_000);

type Caso = Parameters<typeof avaliarCancelamento>[0];
const caso = (parcial: Partial<Caso> = {}): Caso => ({
  papel: 'administrador',
  ehDono: false,
  status: 'agendado',
  inicio: INICIO,
  agora: antes(24 * 60),
  ...parcial,
});

describe('avaliarCancelamento', () => {
  it.each(['agendado', 'confirmado'] as const)('cancela um %s', (status) => {
    expect(avaliarCancelamento(caso({ status }))).toBe('cancelar');
  });

  it('o cliente cancela o seu com 2 h exatas, e não com 1 min a menos', () => {
    const dono = { papel: 'cliente', ehDono: true } as const;
    expect(avaliarCancelamento(caso({ ...dono, agora: antes(120) }))).toBe('cancelar');
    for (const minutos of [119.999, 90, 0, -10]) {
      expect(() => avaliarCancelamento(caso({ ...dono, agora: antes(minutos) }))).toThrow(
        RegraVioladaError,
      );
    }
  });

  it('o administrador cancela até antes do início, nunca no instante dele', () => {
    expect(avaliarCancelamento(caso({ agora: antes(0.001) }))).toBe('cancelar');
    for (const minutos of [0, -1]) {
      expect(() => avaliarCancelamento(caso({ agora: antes(minutos) }))).toThrow(RegraVioladaError);
    }
  });

  it('cliente alheio e barbeiro são 403, mesmo sobre cancelado', () => {
    for (const parcial of [
      { papel: 'cliente', ehDono: false },
      { papel: 'barbeiro', ehDono: false },
    ] as const) {
      expect(() => avaliarCancelamento(caso({ ...parcial, status: 'cancelado' }))).toThrow(
        AgendamentoNaoPermitidoError,
      );
    }
  });

  it('já cancelado não muda nada, mesmo fora do prazo', () => {
    expect(avaliarCancelamento(caso({ status: 'cancelado', agora: antes(-60) }))).toBe(
      'ja_cancelado',
    );
  });

  it.each(STATUS_AGENDAMENTO.filter((s) => !['agendado', 'confirmado', 'cancelado'].includes(s)))(
    'recusa o status %s',
    (status) => {
      expect(() => avaliarCancelamento(caso({ status }))).toThrow(RegraVioladaError);
    },
  );
});

describe('lerMotivo', () => {
  it('é opcional, aparado, e só do administrador', () => {
    expect(lerMotivo(undefined, 'administrador')).toBeNull();
    expect(lerMotivo('  Fictício ', 'administrador')).toBe('Fictício');
    expect(lerMotivo('   ', 'cliente')).toBeNull();
    expect(() => lerMotivo('Fictício', 'cliente')).toThrow(RegraVioladaError);
  });

  it('200 caracteres cabem; 201 é 422; o que não é texto é 400', () => {
    expect(lerMotivo('✂'.repeat(200), 'administrador')).toHaveLength(200);
    expect(() => lerMotivo('a'.repeat(201), 'administrador')).toThrow(RegraVioladaError);
    expect(() => lerMotivo(7, 'administrador')).toThrow(DadosAgendamentoInvalidosError);
  });
});
