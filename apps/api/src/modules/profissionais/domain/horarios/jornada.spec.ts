import { describe, expect, it } from 'vitest';
import { DadosProfissionalInvalidosError } from '../erros.js';
import { alterarDia, lerDiaSemana, type DiaDeTrabalho } from './jornada.js';

const VAZIO: DiaDeTrabalho = { faixas: [], intervalos: [] };
const trecho = (inicio: string, fim: string) => ({ inicio, fim });

function camposComErro(acao: () => unknown): string[] {
  try {
    acao();
  } catch (erro) {
    if (erro instanceof DadosProfissionalInvalidosError) return erro.erros.map((e) => e.campo);
    throw erro;
  }
  return [];
}

describe('jornada do dia: faixas', () => {
  it('ordena as faixas e aceita adjacentes e fim em 24:00', () => {
    const dia = alterarDia(VAZIO, {
      faixas: [trecho('12:00', '24:00'), trecho('09:00', '12:00')],
      intervalos: undefined,
    });
    expect(dia.faixas).toEqual([
      { inicioMinuto: 540, fimMinuto: 720 },
      { inicioMinuto: 720, fimMinuto: 1440 },
    ]);
  });

  it('recusa sobreposição', () => {
    const faixas = [trecho('09:00', '12:00'), trecho('11:00', '14:00')];
    expect(camposComErro(() => alterarDia(VAZIO, { faixas, intervalos: undefined }))).toEqual([
      'faixas',
    ]);
  });

  it.each([
    [[trecho('12:00', '12:00')]],
    [[trecho('13:00', '12:00')]],
    [[trecho('24:00', '24:00')]],
    [[trecho('9:00', '12:00')]],
    [[trecho('09:00', '12:60')]],
    [[null]],
    ['09:00'],
    [Array.from({ length: 11 }, (_, i) => trecho(`${String(i).padStart(2, '0')}:00`, '23:00'))],
  ])('recusa formato inválido %j', (faixas) => {
    expect(camposComErro(() => alterarDia(VAZIO, { faixas, intervalos: undefined }))).toEqual([
      'faixas',
    ]);
  });

  it('exige ao menos um campo', () => {
    expect(
      camposComErro(() => alterarDia(VAZIO, { faixas: undefined, intervalos: undefined })),
    ).toEqual(['faixas']);
  });

  it('aceita lista vazia para limpar o dia', () => {
    const atual = { faixas: [{ inicioMinuto: 0, fimMinuto: 60 }], intervalos: [] };
    expect(alterarDia(atual, { faixas: [], intervalos: undefined }).faixas).toEqual([]);
  });

  it('só aceita dia da semana de 0 a 6', () => {
    expect(lerDiaSemana('0')).toBe(0);
    for (const valor of ['7', '-1', '01', 'segunda']) {
      expect(camposComErro(() => lerDiaSemana(valor))).toEqual(['diaSemana']);
    }
  });
});

describe('jornada do dia: intervalos', () => {
  const comJornada = alterarDia(VAZIO, {
    faixas: [trecho('09:00', '12:00'), trecho('12:00', '18:00')],
    intervalos: [],
  });
  const enviar = (intervalos: unknown) =>
    camposComErro(() => alterarDia(comJornada, { faixas: undefined, intervalos }));

  it('aceita intervalo dentro da união de faixas contíguas e preserva as faixas', () => {
    const dia = alterarDia(comJornada, {
      faixas: undefined,
      intervalos: [trecho('11:30', '12:30')],
    });
    expect(dia.intervalos).toEqual([{ inicioMinuto: 690, fimMinuto: 750 }]);
    expect(dia.faixas).toEqual(comJornada.faixas);
  });

  it('aceita intervalos adjacentes', () => {
    expect(enviar([trecho('12:00', '13:00'), trecho('13:00', '14:00')])).toEqual([]);
  });

  it.each([
    [[trecho('08:00', '09:30')]],
    [[trecho('17:30', '18:30')]],
    [[trecho('20:00', '21:00')]],
    [[trecho('12:00', '13:00'), trecho('12:30', '14:00')]],
    [[trecho('13:00', '12:00')]],
  ])('recusa intervalo inválido %j', (intervalos) => {
    expect(enviar(intervalos)).toEqual(['intervalos']);
  });

  it('recusa intervalo que cai no vão entre duas faixas', () => {
    const entrada = {
      faixas: [trecho('09:00', '12:00'), trecho('13:00', '18:00')],
      intervalos: [trecho('11:30', '13:30')],
    };
    expect(camposComErro(() => alterarDia(VAZIO, entrada))).toEqual(['intervalos']);
  });

  it('acusa em faixas quando a nova jornada deixa de conter um intervalo salvo', () => {
    const comIntervalo = alterarDia(comJornada, {
      faixas: undefined,
      intervalos: [trecho('12:00', '13:00')],
    });
    const entrada = { faixas: [trecho('09:00', '11:00')], intervalos: undefined };
    expect(camposComErro(() => alterarDia(comIntervalo, entrada))).toEqual(['faixas']);
  });

  it('devolve os erros das duas listas de uma vez', () => {
    const entrada = { faixas: 'x', intervalos: 'y' };
    expect(camposComErro(() => alterarDia(VAZIO, entrada))).toEqual(['faixas', 'intervalos']);
  });
});
