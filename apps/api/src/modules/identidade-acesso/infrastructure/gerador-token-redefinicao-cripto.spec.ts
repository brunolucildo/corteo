import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GeradorTokenRedefinicaoCripto } from './gerador-token-redefinicao-cripto.js';

describe('GeradorTokenRedefinicaoCripto', () => {
  const gerador = new GeradorTokenRedefinicaoCripto();

  it('gera 32 bytes aleatórios em base64url (43 caracteres), sem repetir', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => gerador.gerar().token));
    expect(tokens.size).toBe(50);
    for (const t of tokens) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(gerador.formatoValido(t)).toBe(true);
    }
  });

  it('o hash é o SHA-256 (hex) do token, e o token nunca aparece no hash', () => {
    const { token, hash } = gerador.gerar();
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hash).not.toContain(token);
    expect(gerador.hashDe(token)).toBe(hash);
  });

  it('rejeita formato inválido antes de ir ao banco', () => {
    for (const lixo of [
      '',
      'curto',
      'a'.repeat(42),
      'a'.repeat(44),
      `${'a'.repeat(42)}=`,
      `${'a'.repeat(42)}!`,
    ]) {
      expect(gerador.formatoValido(lixo), lixo).toBe(false);
    }
  });
});
