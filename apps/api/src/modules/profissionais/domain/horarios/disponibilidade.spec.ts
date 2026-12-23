import { describe, expect, it } from 'vitest';
import { calcularDisponibilidadeConfigurada, type RegrasDeHorario } from './disponibilidade.js';

const SEM_REGRAS: RegrasDeHorario = {
  faixas: [],
  intervalos: [],
  folgas: [],
  ausencias: [],
  bloqueios: [],
};
/** 2027-01-11 é uma segunda-feira. */
const SEGUNDA = '2027-01-11';
const trecho = (inicio: number, fim: number, diaSemana = 1) => ({
  diaSemana,
  inicioMinuto: inicio * 60,
  fimMinuto: fim * 60,
});
const horas = (regras: Partial<RegrasDeHorario>, data = SEGUNDA) =>
  calcularDisponibilidadeConfigurada({ ...SEM_REGRAS, ...regras }, data, 'America/Sao_Paulo').map(
    (j) => `${j.inicio}-${j.fim}`,
  );

describe('disponibilidade configurada: jornada', () => {
  it('sem jornada não há janelas', () => {
    expect(horas({})).toEqual([]);
  });

  it('usa só as faixas do dia da semana da data, em ordem', () => {
    expect(horas({ faixas: [trecho(13, 18), trecho(9, 12), trecho(8, 10, 2)] })).toEqual([
      '09:00-12:00',
      '13:00-18:00',
    ]);
  });

  it('une faixas adjacentes', () => {
    expect(horas({ faixas: [trecho(9, 12), trecho(12, 14)] })).toEqual(['09:00-14:00']);
  });

  it('escreve 24:00 no fim do dia e devolve os instantes em UTC', () => {
    const [janela] = calcularDisponibilidadeConfigurada(
      { ...SEM_REGRAS, faixas: [trecho(22, 24)] },
      SEGUNDA,
      'America/Sao_Paulo',
    );
    expect(janela).toMatchObject({ inicio: '22:00', fim: '24:00' });
    expect(janela?.inicioEm.toISOString()).toBe('2027-01-12T01:00:00.000Z');
    expect(janela?.fimEm.toISOString()).toBe('2027-01-12T03:00:00.000Z');
  });
});

describe('disponibilidade configurada: intervalos', () => {
  it('desconta o intervalo do dia da jornada', () => {
    const regras = { faixas: [trecho(9, 18)], intervalos: [trecho(12, 13), trecho(9, 10, 2)] };
    expect(horas(regras)).toEqual(['09:00-12:00', '13:00-18:00']);
  });
});

describe('disponibilidade configurada: exceções', () => {
  const faixas = [trecho(9, 18)];
  const bloqueio = (inicio: number, fim: number, data = SEGUNDA) => ({
    data,
    inicioMinuto: inicio * 60,
    fimMinuto: fim * 60,
  });

  it('folga zera o dia (2027-01-10 é domingo com jornada de domingo)', () => {
    const regras = { faixas: [trecho(9, 18, 0)], folgas: [{ data: '2027-01-10' }] };
    expect(horas(regras, '2027-01-10')).toEqual([]);
    expect(horas(regras, '2027-01-17')).toEqual(['09:00-18:00']);
  });

  it('ausência zera do primeiro ao último dia, inclusive, e a jornada volta depois', () => {
    const regras = {
      faixas: [0, 1, 2, 3, 4, 5, 6].map((dia) => trecho(9, 18, dia)),
      ausencias: [{ dataInicio: '2027-01-10', dataFim: '2027-01-20' }],
    };
    for (const data of ['2027-01-10', '2027-01-15', '2027-01-20']) {
      expect(horas(regras, data)).toEqual([]);
    }
    for (const data of ['2027-01-09', '2027-01-21']) {
      expect(horas(regras, data)).toEqual(['09:00-18:00']);
    }
  });

  it('bloqueio no meio divide a janela', () => {
    expect(horas({ faixas, bloqueios: [bloqueio(14, 15)] })).toEqual([
      '09:00-14:00',
      '15:00-18:00',
    ]);
  });

  it('bloqueios sobrepostos, fora da jornada ou de outra data', () => {
    const bloqueios = [
      bloqueio(8, 10),
      bloqueio(9, 11),
      bloqueio(20, 21),
      bloqueio(12, 13, '2027-01-12'),
    ];
    expect(horas({ faixas, bloqueios })).toEqual(['11:00-18:00']);
  });

  it('combina jornada, intervalo e bloqueio', () => {
    const regras = { faixas, intervalos: [trecho(12, 13)], bloqueios: [bloqueio(14, 15)] };
    expect(horas(regras)).toEqual(['09:00-12:00', '13:00-14:00', '15:00-18:00']);
  });
});

describe('disponibilidade configurada: horário de verão', () => {
  const calcular = (inicio: number, fim: number, data: string, fuso: string) =>
    calcularDisponibilidadeConfigurada(
      {
        ...SEM_REGRAS,
        faixas: [
          {
            diaSemana: new Date(`${data}T00:00:00Z`).getUTCDay(),
            inicioMinuto: inicio,
            fimMinuto: fim,
          },
        ],
      },
      data,
      fuso,
    ).map((j) => ({
      local: `${j.inicio}-${j.fim}`,
      horas: (j.fimEm.getTime() - j.inicioEm.getTime()) / 3_600_000,
    }));
  const NY = 'America/New_York';

  it('mantém o horário local antes e depois da mudança', () => {
    for (const data of ['2027-03-13', '2027-03-15', '2027-11-06', '2027-11-08']) {
      expect(calcular(540, 1080, data, NY)).toEqual([{ local: '09:00-18:00', horas: 9 }]);
    }
  });

  it('no dia do salto a janela encolhe e a borda inexistente avança', () => {
    expect(calcular(60, 240, '2027-03-14', NY)).toEqual([{ local: '01:00-04:00', horas: 2 }]);
    expect(calcular(150, 240, '2027-03-14', NY)).toEqual([{ local: '03:00-04:00', horas: 1 }]);
  });

  it('janela inteira dentro do salto deixa de existir', () => {
    expect(calcular(120, 180, '2027-03-14', NY)).toEqual([]);
  });

  it('no dia da hora repetida a janela local é considerada uma única vez', () => {
    expect(calcular(0, 180, '2027-11-07', NY)).toEqual([{ local: '00:00-03:00', horas: 4 }]);
    expect(calcular(60, 90, '2027-11-07', NY)).toEqual([{ local: '01:00-01:30', horas: 0.5 }]);
  });

  it('Santiago: início e fim do dia em datas de transição', () => {
    expect(calcular(0, 120, '2027-09-05', 'America/Santiago')).toEqual([
      { local: '01:00-02:00', horas: 1 },
    ]);
    expect(calcular(1320, 1440, '2027-04-03', 'America/Santiago')).toEqual([
      { local: '22:00-24:00', horas: 3 },
    ]);
    // Véspera do salto: 24:00 não existe, o texto continua 24:00.
    expect(calcular(1320, 1440, '2027-09-04', 'America/Santiago')).toEqual([
      { local: '22:00-24:00', horas: 2 },
    ]);
  });
});
