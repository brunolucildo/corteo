import { describe, expect, it } from 'vitest';
import { dataLocal, minutoLocal, primeiroInstante } from './fuso.js';

describe('fuso', () => {
  it('converte hora local em instante UTC', () => {
    expect(primeiroInstante('2027-01-11', 540, 'America/Sao_Paulo').toISOString()).toBe(
      '2027-01-11T12:00:00.000Z',
    );
  });

  it('aceita o minuto 1440 como a meia-noite do dia seguinte', () => {
    expect(primeiroInstante('2027-01-11', 1440, 'UTC').toISOString()).toBe(
      '2027-01-12T00:00:00.000Z',
    );
  });

  it('devolve a data local de um instante', () => {
    const instante = new Date('2027-01-12T01:30:00.000Z');
    expect(dataLocal(instante, 'America/Sao_Paulo')).toBe('2027-01-11');
    expect(dataLocal(instante, 'Asia/Tokyo')).toBe('2027-01-12');
  });

  it('conta os minutos locais a partir da meia-noite da data informada', () => {
    const instante = new Date('2027-01-12T03:00:00.000Z');
    expect(minutoLocal('2027-01-11', instante, 'America/Sao_Paulo')).toBe(1440);
  });
});

const iso = (data: string, minuto: number, fuso: string): string =>
  primeiroInstante(data, minuto, fuso).toISOString();

describe('fuso: horário de verão', () => {
  const NY = 'America/New_York';

  it('New York, início (2027-03-14): a hora inexistente avança para o fim do salto', () => {
    expect(iso('2027-03-14', 119, NY)).toBe('2027-03-14T06:59:00.000Z');
    expect(iso('2027-03-14', 120, NY)).toBe('2027-03-14T07:00:00.000Z');
    expect(iso('2027-03-14', 150, NY)).toBe('2027-03-14T07:00:00.000Z');
    expect(iso('2027-03-14', 180, NY)).toBe('2027-03-14T07:00:00.000Z');
  });

  it('New York, fim (2027-11-07): a hora repetida usa a primeira ocorrência', () => {
    expect(iso('2027-11-07', 90, NY)).toBe('2027-11-07T05:30:00.000Z');
    expect(iso('2027-11-07', 120, NY)).toBe('2027-11-07T07:00:00.000Z');
  });

  it('Santiago salta a meia-noite no início (2027-09-05)', () => {
    expect(iso('2027-09-05', 0, 'America/Santiago')).toBe('2027-09-05T04:00:00.000Z');
    expect(iso('2027-09-04', 1440, 'America/Santiago')).toBe('2027-09-05T04:00:00.000Z');
  });

  it('Santiago repete a última hora do dia no fim (2027-04-03)', () => {
    expect(iso('2027-04-03', 1380, 'America/Santiago')).toBe('2027-04-04T02:00:00.000Z');
    expect(iso('2027-04-03', 1440, 'America/Santiago')).toBe('2027-04-04T04:00:00.000Z');
  });

  it('São Paulo não muda de deslocamento ao longo do ano', () => {
    for (const data of ['2027-03-14', '2027-07-01', '2027-11-07']) {
      expect(iso(data, 540, 'America/Sao_Paulo')).toBe(`${data}T12:00:00.000Z`);
    }
  });
});
