import { describe, expect, it } from 'vitest';
import { detalharDia } from './agenda-do-dia.js';

// 2027-01-11 é segunda-feira (dia 1).
const DIA = '2027-01-11';
const regras = {
  faixas: [
    { diaSemana: 1, inicioMinuto: 720, fimMinuto: 1080 },
    { diaSemana: 1, inicioMinuto: 540, fimMinuto: 720 },
    { diaSemana: 2, inicioMinuto: 0, fimMinuto: 60 },
  ],
  intervalos: [{ diaSemana: 1, inicioMinuto: 720, fimMinuto: 780 }],
  folgas: [],
  ausencias: [],
  bloqueios: [],
};

describe('o dia de um profissional na agenda', () => {
  it('une as faixas contíguas do dia e lista o intervalo', () => {
    expect(detalharDia(regras, DIA)).toEqual({
      faixas: [{ inicioMinuto: 540, fimMinuto: 1080 }],
      indisponiveis: [{ tipo: 'intervalo', inicioMinuto: 720, fimMinuto: 780 }],
    });
  });

  it('folga, férias e ausência tomam o dia todo; o bloqueio, o seu trecho, sem motivo', () => {
    const { indisponiveis } = detalharDia(
      {
        ...regras,
        folgas: [{ data: DIA }],
        ausencias: [
          { tipo: 'ferias', dataInicio: '2027-01-01', dataFim: DIA },
          { tipo: 'ausencia', dataInicio: DIA, dataFim: DIA },
          { tipo: 'ausencia', dataInicio: '2027-01-12', dataFim: '2027-01-13' },
        ],
        bloqueios: [
          { data: DIA, inicioMinuto: 600, fimMinuto: 660 },
          { data: '2027-01-12', inicioMinuto: 600, fimMinuto: 660 },
        ],
      },
      DIA,
    );
    expect(indisponiveis).toEqual([
      { tipo: 'folga', inicioMinuto: 0, fimMinuto: 1440 },
      { tipo: 'ferias', inicioMinuto: 0, fimMinuto: 1440 },
      { tipo: 'ausencia', inicioMinuto: 0, fimMinuto: 1440 },
      { tipo: 'bloqueio', inicioMinuto: 600, fimMinuto: 660 },
      { tipo: 'intervalo', inicioMinuto: 720, fimMinuto: 780 },
    ]);
  });
});
