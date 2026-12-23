import { describe, expect, it } from 'vitest';
import { normalizarNome, TAMANHO_MAXIMO_NOME } from './nome.js';

describe('normalizarNome', () => {
  it('apara espaços', () => {
    expect(normalizarNome('  Maria Ficticia ')).toBe('Maria Ficticia');
  });

  it('recusa vazio, só espaços, controle e acima de 120', () => {
    expect(normalizarNome('')).toBeUndefined();
    expect(normalizarNome('   ')).toBeUndefined();
    expect(normalizarNome('a\nb')).toBeUndefined();
    expect(normalizarNome('a'.repeat(TAMANHO_MAXIMO_NOME))).toBeDefined();
    expect(normalizarNome('a'.repeat(TAMANHO_MAXIMO_NOME + 1))).toBeUndefined();
  });
});
