import { describe, expect, it } from 'vitest';
import {
  calcularDisponibilidadeConfigurada,
  intervaloCabeNasJanelas,
  type RegrasDeHorario,
} from './disponibilidade.js';

// 2027-03-14 (salto de 02:00 para 03:00) e 2027-11-07 (01:00 a 02:00 repetida) são domingos.
const FUSO = 'America/New_York';

function regras(parcial: Partial<RegrasDeHorario>): RegrasDeHorario {
  return { faixas: [], intervalos: [], folgas: [], ausencias: [], bloqueios: [], ...parcial };
}

const domingo = (inicioMinuto: number, fimMinuto: number) => ({
  diaSemana: 0,
  inicioMinuto,
  fimMinuto,
});

function cabe(r: RegrasDeHorario, data: string, inicio: string, fim: string): boolean {
  const janelas = calcularDisponibilidadeConfigurada(r, data, FUSO);
  return intervaloCabeNasJanelas(janelas, new Date(inicio), new Date(fim));
}

describe('intervaloCabeNasJanelas', () => {
  const dia = '2027-01-10';
  const comIntervalo = regras({
    faixas: [domingo(9 * 60, 18 * 60)],
    intervalos: [domingo(12 * 60, 13 * 60)],
  });

  it('aceita as bordas da janela e recusa o que passa um minuto', () => {
    expect(cabe(comIntervalo, dia, '2027-01-10T09:00:00-05:00', '2027-01-10T12:00:00-05:00')).toBe(
      true,
    );
    expect(cabe(comIntervalo, dia, '2027-01-10T08:59:00-05:00', '2027-01-10T09:30:00-05:00')).toBe(
      false,
    );
    expect(cabe(comIntervalo, dia, '2027-01-10T11:31:00-05:00', '2027-01-10T12:01:00-05:00')).toBe(
      false,
    );
  });

  it('recusa o intervalo que atravessa a pausa', () => {
    expect(cabe(comIntervalo, dia, '2027-01-10T11:00:00-05:00', '2027-01-10T14:00:00-05:00')).toBe(
      false,
    );
  });

  it('sem janelas (folga), nada cabe', () => {
    const folga = { ...comIntervalo, folgas: [{ data: dia }] };
    expect(cabe(folga, dia, '2027-01-10T10:00:00-05:00', '2027-01-10T10:30:00-05:00')).toBe(false);
  });

  it('une janelas encostadas por um bloqueio dentro do salto', () => {
    const r = regras({
      faixas: [domingo(0, 6 * 60)],
      bloqueios: [{ data: '2027-03-14', inicioMinuto: 2 * 60, fimMinuto: 3 * 60 }],
    });
    expect(calcularDisponibilidadeConfigurada(r, '2027-03-14', FUSO)).toHaveLength(2);
    expect(cabe(r, '2027-03-14', '2027-03-14T01:30:00-05:00', '2027-03-14T03:30:00-04:00')).toBe(
      true,
    );
  });

  it('no salto, a duração é tempo real decorrido', () => {
    const r = regras({ faixas: [domingo(60, 4 * 60)] });
    // 01:00 a 04:00 locais são só duas horas reais.
    expect(cabe(r, '2027-03-14', '2027-03-14T06:00:00Z', '2027-03-14T08:00:00Z')).toBe(true);
    expect(cabe(r, '2027-03-14', '2027-03-14T06:00:00Z', '2027-03-14T08:01:00Z')).toBe(false);
  });

  it('na hora repetida, as duas ocorrências cabem na janela que a contém', () => {
    const r = regras({ faixas: [domingo(0, 3 * 60)] });
    expect(cabe(r, '2027-11-07', '2027-11-07T01:30:00-04:00', '2027-11-07T02:00:00-04:00')).toBe(
      true,
    );
    expect(cabe(r, '2027-11-07', '2027-11-07T01:30:00-05:00', '2027-11-07T02:00:00-05:00')).toBe(
      true,
    );
  });
});
