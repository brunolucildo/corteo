import { describe, expect, it } from 'vitest';
import { digitosDeBuscaPorTelefone, normalizarTelefone } from './telefone.js';

// Telefones FICTÍCIOS.
describe('normalizarTelefone', () => {
  it.each([
    ['(11) 90000-0000', '+5511900000000'],
    ['11 3000.0000', '+551130000000'],
    ['+55 (11) 90000-0000', '+5511900000000'],
    ['+351 210 000 000', '+351210000000'],
    ['+12345678', '+12345678'],
    ['+123456789012345', '+123456789012345'],
  ])('%s vira %s', (entrada, esperado) => {
    expect(normalizarTelefone(entrada)).toBe(esperado);
  });

  it.each([
    '900000000',
    '551190000000000',
    '+1234567',
    '+1234567890123456',
    '11 9000a-0000',
    '11+900000000',
    '++5511900000000',
    '',
  ])('recusa %j', (entrada) => {
    expect(normalizarTelefone(entrada)).toBeUndefined();
  });

  it('recusa o que não é texto', () => {
    expect(normalizarTelefone(11900000000)).toBeUndefined();
  });
});

describe('digitosDeBuscaPorTelefone', () => {
  it('extrai os dígitos de um texto só com dígitos e pontuação', () => {
    expect(digitosDeBuscaPorTelefone('(11) 9000')).toBe('119000');
    expect(digitosDeBuscaPorTelefone('+55 11')).toBe('5511');
  });

  it.each(['12', '()-', 'Ana 119000', '11a'])('%j não procura no telefone', (busca) => {
    expect(digitosDeBuscaPorTelefone(busca)).toBeUndefined();
  });
});

describe('DDD com zero', () => {
  it('sem código do país é recusado', () => {
    expect(normalizarTelefone('0900000000')).toBeUndefined();
  });
});
