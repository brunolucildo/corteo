import { describe, expect, it } from 'vitest';
import {
  ALFABETO_CODIGO_ENTRADA,
  TAMANHO_CODIGO_ENTRADA,
  gerarCodigoEntrada,
  normalizarCodigoEntrada,
} from './codigo-entrada.js';
import { CodigoEntradaInvalidoError } from './erros.js';

describe('código de entrada', () => {
  it('tem 8 caracteres de comprimento fixo', () => {
    expect(TAMANHO_CODIGO_ENTRADA).toBe(8);
  });

  it('o alfabeto não tem 0, O, 1, I, L, nem minúsculas, nem repetições', () => {
    for (const proibido of ['0', 'O', '1', 'I', 'L']) {
      expect(ALFABETO_CODIGO_ENTRADA).not.toContain(proibido);
    }
    expect(ALFABETO_CODIGO_ENTRADA).toBe(ALFABETO_CODIGO_ENTRADA.toUpperCase());
    expect(new Set(ALFABETO_CODIGO_ENTRADA).size).toBe(ALFABETO_CODIGO_ENTRADA.length);
    expect(ALFABETO_CODIGO_ENTRADA).toHaveLength(31); // 8 dígitos (2-9) + 23 letras
  });

  it('gera códigos com comprimento e formato válidos (muitas amostras)', () => {
    const formato = /^[2-9A-HJKMNP-Z]{8}$/; // o mesmo formato do CHECK do banco
    for (let i = 0; i < 2000; i += 1) {
      const codigo = gerarCodigoEntrada();
      expect(codigo).toHaveLength(8);
      expect(codigo).toMatch(formato);
    }
  });

  it('não repete em uma amostra grande (fonte aleatória, espaço de 31^8)', () => {
    const vistos = new Set(Array.from({ length: 5000 }, () => gerarCodigoEntrada()));
    expect(vistos.size).toBe(5000);
  });

  it('usa todos os símbolos do alfabeto ao longo das amostras', () => {
    const usados = new Set(Array.from({ length: 3000 }, () => gerarCodigoEntrada()).join(''));
    expect([...usados].sort().join('')).toBe([...ALFABETO_CODIGO_ENTRADA].sort().join(''));
  });

  describe('normalizarCodigoEntrada', () => {
    it('aceita código válido e normaliza caixa e espaços das pontas', () => {
      expect(normalizarCodigoEntrada('  abcd2345 ')).toBe('ABCD2345');
      expect(normalizarCodigoEntrada('ZZ999999')).toBe('ZZ999999');
    });

    it.each([
      ['curto', 'ABCD234'],
      ['longo', 'ABCD23456'],
      ['vazio', ''],
      ['com 0', 'ABCD2340'],
      ['com O', 'ABCD234O'],
      ['com 1', 'ABCD2341'],
      ['com I', 'ABCD234I'],
      ['com L', 'ABCD234L'],
      ['com símbolo', 'ABCD-234'],
      ['com espaço no meio', 'ABCD 234'],
      ['com acento', 'ABCD234Á'],
    ])('recusa código %s', (_nome, codigo) => {
      expect(() => normalizarCodigoEntrada(codigo)).toThrow(CodigoEntradaInvalidoError);
    });

    it('a mensagem de erro não repete a entrada', () => {
      try {
        normalizarCodigoEntrada('segredo-123');
        expect.unreachable();
      } catch (erro) {
        expect((erro as Error).message).not.toContain('segredo');
      }
    });
  });
});
