import { describe, expect, it } from 'vitest';
import {
  MENSAGEM_SENHA_FRACA,
  MENSAGEM_SENHA_LONGA,
  TAMANHO_MAXIMO_SENHA,
  validarPoliticaSenha,
} from './senha.js';

describe('validarPoliticaSenha', () => {
  it('aceita senha com 8+ caracteres, maiúscula, número e símbolo', () => {
    expect(validarPoliticaSenha('Abcdef1!')).toBeUndefined();
    expect(validarPoliticaSenha('Ação-Boa_9')).toBeUndefined();
  });

  it.each([
    ['curta', 'Ab1!xyz'],
    ['sem maiúscula', 'abcdef1!'],
    ['sem número', 'Abcdefg!'],
    ['sem símbolo', 'Abcdefg1'],
    ['espaço não é símbolo', 'Abcdef1 '],
    ['vazia', ''],
  ])('recusa senha %s', (_nome, senha) => {
    expect(validarPoliticaSenha(senha)).toBe(MENSAGEM_SENHA_FRACA);
  });

  it('aceita 128 caracteres e recusa 129', () => {
    const base = 'Aa1!';
    expect(validarPoliticaSenha(base + 'x'.repeat(TAMANHO_MAXIMO_SENHA - base.length))).toBe(
      undefined,
    );
    expect(validarPoliticaSenha(base + 'x'.repeat(TAMANHO_MAXIMO_SENHA - base.length + 1))).toBe(
      MENSAGEM_SENHA_LONGA,
    );
  });
});
