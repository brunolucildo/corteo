import { describe, expect, it } from 'vitest';
import { DadosProfissionalInvalidosError } from '../erros.js';
import { validarAusencia, validarBloqueio, validarFolga } from './excecoes.js';

function camposComErro(acao: () => unknown): string[] {
  try {
    acao();
  } catch (erro) {
    if (erro instanceof DadosProfissionalInvalidosError) return erro.erros.map((e) => e.campo);
    throw erro;
  }
  return [];
}

const FERIAS = { tipo: 'ferias', dataInicio: '2027-01-10', dataFim: '2027-01-20' };

describe('folga', () => {
  it('aceita uma data de calendário', () => {
    expect(validarFolga({ data: '2027-01-10' })).toEqual({ data: '2027-01-10' });
  });

  it.each([undefined, '', '2027-02-30', '10/01/2027', '1999-12-31', '2101-01-01'])(
    'recusa a data %j',
    (data) => {
      expect(camposComErro(() => validarFolga({ data }))).toEqual(['data']);
    },
  );
});

describe('férias e ausência', () => {
  it('férias dispensam motivo; o período de um dia vale', () => {
    expect(validarAusencia({ ...FERIAS, dataFim: '2027-01-10' })).toMatchObject({
      motivo: null,
    });
  });

  it('ausência exige motivo', () => {
    const entrada = { ...FERIAS, tipo: 'ausencia' };
    expect(camposComErro(() => validarAusencia(entrada))).toEqual(['motivo']);
    expect(validarAusencia({ ...entrada, motivo: '  Curso  ' }).motivo).toBe('Curso');
  });

  it.each(['', '   ', 'x'.repeat(201), 'a\u0000b', 5])('recusa o motivo %j', (motivo) => {
    expect(camposComErro(() => validarAusencia({ ...FERIAS, motivo }))).toEqual(['motivo']);
  });

  it('recusa período invertido', () => {
    const entrada = { ...FERIAS, dataFim: '2027-01-09' };
    expect(camposComErro(() => validarAusencia(entrada))).toEqual(['dataFim']);
  });

  it('devolve todos os erros', () => {
    expect(camposComErro(() => validarAusencia({}))).toEqual(['tipo', 'dataInicio', 'dataFim']);
  });
});

describe('bloqueio', () => {
  const bloqueio = { data: '2027-01-11', inicio: '14:00', fim: '15:00' };

  it('converte as horas em minutos; o motivo é opcional', () => {
    expect(validarBloqueio(bloqueio)).toEqual({
      data: '2027-01-11',
      inicioMinuto: 840,
      fimMinuto: 900,
      motivo: null,
    });
  });

  it('recusa fim igual ou anterior ao início', () => {
    expect(camposComErro(() => validarBloqueio({ ...bloqueio, fim: '14:00' }))).toEqual(['fim']);
  });

  it('devolve todos os erros', () => {
    expect(camposComErro(() => validarBloqueio({ motivo: '' }))).toEqual([
      'data',
      'inicio',
      'fim',
      'motivo',
    ]);
  });
});

describe('alteração parcial: o estado resultante é validado', () => {
  const ferias = { ...FERIAS, tipo: 'ferias' as const, motivo: null };
  const bloqueio = { data: '2027-01-11', inicioMinuto: 1320, fimMinuto: 1440, motivo: 'Curso' };

  it('mantém o que não foi enviado, inclusive o fim em 24:00', () => {
    expect(validarBloqueio({ inicio: '23:00' }, bloqueio)).toEqual({
      ...bloqueio,
      inicioMinuto: 1380,
    });
  });

  it('motivo null apaga o motivo opcional', () => {
    expect(validarBloqueio({ motivo: null }, bloqueio).motivo).toBeNull();
  });

  it('recusa período que fica invertido com o que já estava salvo', () => {
    expect(camposComErro(() => validarAusencia({ dataInicio: '2027-02-01' }, ferias))).toEqual([
      'dataFim',
    ]);
  });

  it('exige motivo ao transformar férias sem motivo em ausência', () => {
    expect(camposComErro(() => validarAusencia({ tipo: 'ausencia' }, ferias))).toEqual(['motivo']);
  });

  it('exige ao menos um campo', () => {
    expect(camposComErro(() => validarFolga({}, { data: '2027-01-10' }))).toEqual(['data']);
    expect(camposComErro(() => validarAusencia({}, ferias))).toEqual(['tipo']);
    expect(camposComErro(() => validarBloqueio({ outro: 1 }, bloqueio))).toEqual(['data']);
  });
});
