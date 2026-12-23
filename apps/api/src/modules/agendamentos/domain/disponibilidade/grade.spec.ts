import { describe, expect, it } from 'vitest';
import { primeiroInstante } from '../../../../shared/fuso.js';
import { calcularGrade, inicioLivre, type Faixa, type Ocupacao } from './grade.js';

const FUSO = 'America/Sao_Paulo';
/** Segunda-feira. */
const DATA = '2027-01-11';
const min = (hora: number, minuto = 0): number => hora * 60 + minuto;
const servico = (duracaoMinutos: number, tempoAdicionalMinutos = 0) => ({
  duracaoMinutos,
  tempoAdicionalMinutos,
});

interface Cenario {
  /** Faixas da jornada, já unidas: é delas que partem as âncoras. */
  faixas?: [number, number][];
  /** O que sobra livre (o recorte de intervalo e bloqueio é testado na 0008); padrão: as faixas. */
  janelas?: [number, number][];
  passo?: number;
  servicos?: ReturnType<typeof servico>[];
  ocupacoes?: Ocupacao[];
  data?: string;
  fuso?: string;
}

/** Horas locais (`HH:MM`) oferecidas, montadas como a consulta faz. */
function inicios({
  faixas = [[min(9), min(18)]],
  janelas = faixas,
  passo = 15,
  servicos = [servico(30)],
  ocupacoes = [],
  data = DATA,
  fuso = FUSO,
}: Cenario = {}): string[] {
  const livres = janelas.map(([de, ate]) => ({
    inicioEm: primeiroInstante(data, de, fuso),
    fimEm: primeiroInstante(data, ate, fuso),
  }));
  return faixas
    .map(([inicioMinuto, fimMinuto]): Faixa => ({ inicioMinuto, fimMinuto }))
    .flatMap((faixa) => calcularGrade(data, faixa, passo, fuso))
    .filter(({ inicio }) =>
      inicioLivre(inicio, {
        servicos,
        ocupacoes,
        cabe: (de, ate) => livres.some((j) => j.inicioEm <= de && ate <= j.fimEm),
      }),
    )
    .map(({ minuto }) =>
      [Math.floor(minuto / 60), minuto % 60].map((n) => String(n).padStart(2, '0')).join(':'),
    );
}

const quartos = (de: number, ate: number): string[] =>
  Array.from({ length: (ate - de) / 15 + 1 }, (_, i) => de + i * 15).map(
    (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
  );

describe('grade de inícios', () => {
  it('09–18 com intervalo 12–13 e 30 min: 09:00–11:30 e 13:00–17:30', () => {
    const janelas: [number, number][] = [
      [min(9), min(12)],
      [min(13), min(18)],
    ];
    expect(inicios({ janelas })).toEqual([
      ...quartos(min(9), min(11, 30)),
      ...quartos(min(13), min(17, 30)),
    ]);
  });

  it('ancora no começo da faixa, não no relógio', () => {
    expect(inicios({ faixas: [[min(9, 30), min(12)]], passo: 60 })).toEqual([
      '09:30',
      '10:30',
      '11:30',
    ]);
  });

  it('bloqueio retira inícios sem deslocar a grade', () => {
    const janelas: [number, number][] = [
      [min(9), min(9, 10)],
      [min(10, 10), min(13)],
    ];
    expect(inicios({ faixas: [[min(9), min(13)]], janelas, passo: 60 })).toEqual([
      '11:00',
      '12:00',
    ]);
  });

  it('soma as durações e o maior tempo adicional', () => {
    expect(
      inicios({
        faixas: [[min(9), min(11)]],
        passo: 30,
        servicos: [servico(30, 10), servico(20, 15)],
      }),
    ).toEqual(['09:00', '09:30']);
  });

  it('não sobrepõe agendamento; encostar na borda vale', () => {
    const ocupado = {
      inicio: new Date('2027-01-11T13:00:00Z'),
      fim: new Date('2027-01-11T13:30:00Z'),
    };
    expect(inicios({ faixas: [[min(9), min(11, 15)]], ocupacoes: [ocupado] })).toEqual([
      '09:00',
      '09:15',
      '09:30',
      '10:30',
      '10:45',
    ]);
  });

  it('descarta a hora que o relógio pula (14/03/2027 em New York)', () => {
    expect(
      inicios({
        data: '2027-03-14',
        fuso: 'America/New_York',
        faixas: [[min(1), min(4)]],
        passo: 30,
      }),
    ).toEqual(['01:00', '01:30', '03:00', '03:30']);
  });

  it('a hora repetida aparece uma vez (07/11/2027 em New York)', () => {
    const grade = calcularGrade(
      '2027-11-07',
      { inicioMinuto: min(1), fimMinuto: min(3) },
      30,
      'America/New_York',
    );
    expect(grade.map((g) => g.inicio.toISOString())).toEqual([
      '2027-11-07T05:00:00.000Z',
      '2027-11-07T05:30:00.000Z',
      '2027-11-07T07:00:00.000Z',
      '2027-11-07T07:30:00.000Z',
    ]);
  });
});
