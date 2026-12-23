import { describe, expect, it } from 'vitest';
import { idCorrelacaoValido, resolverIdCorrelacao } from './correlacao.js';

describe('id de correlação', () => {
  it('aceita UUID e string segura curta', () => {
    expect(idCorrelacaoValido('11111111-2222-3333-4444-555555555555')).toBe(true);
    expect(idCorrelacaoValido('req_abc-123.x')).toBe(true);
  });

  it('rejeita valores inseguros, longos, curtos ou não string', () => {
    expect(idCorrelacaoValido('abc')).toBe(false);
    expect(idCorrelacaoValido('a'.repeat(65))).toBe(false);
    expect(idCorrelacaoValido('inválido com espaço\n{"x":1}')).toBe(false);
    expect(idCorrelacaoValido(['a'])).toBe(false);
    expect(idCorrelacaoValido(undefined)).toBe(false);
  });

  it('gera UUID quando inválido', () => {
    expect(resolverIdCorrelacao('<script>')).toMatch(/^[0-9a-f-]{36}$/);
  });
});
