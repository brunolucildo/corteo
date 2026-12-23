import { describe, expect, it } from 'vitest';
import { fimParaApi, fimParaCampo, formatarData, formatarDataComDia, somarDias } from './horarios';

describe('fim à meia-noite', () => {
  it('00:00 no campo vira 24:00 na API e volta', () => {
    expect(fimParaApi('00:00')).toBe('24:00');
    expect(fimParaCampo('24:00')).toBe('00:00');
  });

  it('outros horários não mudam', () => {
    expect(fimParaApi('18:30')).toBe('18:30');
    expect(fimParaCampo('18:30')).toBe('18:30');
    expect(fimParaApi('')).toBe('');
  });
});

describe('datas locais', () => {
  it('formata sem deslocar o dia', () => {
    expect(formatarData('2027-01-10')).toBe('10/01/2027');
    expect(formatarDataComDia('2027-01-10')).toBe('Domingo, 10/01/2027');
    expect(formatarDataComDia('2027-03-01')).toBe('Segunda-feira, 01/03/2027');
  });

  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-28', 7)).toBe('2027-01-04');
    expect(somarDias('2027-03-04', -7)).toBe('2027-02-25');
  });
});
