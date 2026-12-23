import { describe, expect, it } from 'vitest';
import { formatarReais, lerReais, textoDeCentavos } from './dinheiro';

describe('lerReais', () => {
  it.each([
    ['45', 4500],
    ['45,9', 4590],
    ['45,90', 4590],
    ['1.234,56', 123_456],
    ['1234,56', 123_456],
    ['0', 0],
    ['0,05', 5],
    [' 45,00 ', 4500],
    ['19,99', 1999],
    ['1.000.000', 100_000_000],
  ])('aceita %j', (texto, centavos) => {
    expect(lerReais(texto)).toBe(centavos);
  });

  it.each([
    '',
    'abc',
    '-1',
    '45,999',
    '45.90',
    '45,',
    ',50',
    '1.23,00',
    '1,234.56',
    'R$ 45',
    '1e3',
    '99999999999999999999',
  ])('recusa %j', (texto) => {
    expect(lerReais(texto)).toBeNull();
  });
});

describe('formatação', () => {
  it('volta dos centavos ao texto do campo sem perda', () => {
    expect(textoDeCentavos(0)).toBe('0,00');
    expect(textoDeCentavos(5)).toBe('0,05');
    expect(textoDeCentavos(123_456)).toBe('1234,56');
    expect(lerReais(textoDeCentavos(1999))).toBe(1999);
  });

  it('exibe em reais', () => {
    expect(formatarReais(123_456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
  });
});
