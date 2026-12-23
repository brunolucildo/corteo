import { describe, expect, it } from 'vitest';
import { contarPorDia, diasDoMes } from './contagem.js';

describe('contagem por dia do mês', () => {
  it('lista todos os dias, inclusive os de fevereiro bissexto', () => {
    expect(diasDoMes('2027-02')).toHaveLength(28);
    expect(diasDoMes('2028-02').at(-1)).toBe('2028-02-29');
    expect(diasDoMes('2027-12')[0]).toBe('2027-12-01');
  });

  it('usa o limite do dia local, não o dia em UTC', () => {
    const contagem = contarPorDia(
      [
        // 31/01 23:30 em São Paulo (01/02 em UTC): é de janeiro.
        new Date('2027-02-01T02:30:00.000Z'),
        // 01/02 00:00 em São Paulo.
        new Date('2027-02-01T03:00:00.000Z'),
        new Date('2027-02-02T02:59:00.000Z'),
      ],
      '2027-02',
      'America/Sao_Paulo',
    );
    expect(contagem[0]).toEqual({ data: '2027-02-01', total: 2 });
    expect(contagem.slice(1).every((dia) => dia.total === 0)).toBe(true);
  });

  it('atravessa o horário de verão sem deslocar o dia', () => {
    const contagem = contarPorDia(
      [new Date('2027-03-15T03:59:00.000Z'), new Date('2027-03-15T04:00:00.000Z')],
      '2027-03',
      'America/New_York',
    );
    expect(contagem[13]).toEqual({ data: '2027-03-14', total: 1 });
    expect(contagem[14]).toEqual({ data: '2027-03-15', total: 1 });
  });
});
