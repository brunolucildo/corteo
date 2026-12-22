import { describe, expect, it } from 'vitest';
import { normalizarEmail, TAMANHO_MAXIMO_EMAIL } from './email.js';

describe('normalizarEmail', () => {
  it('apara espaços e converte para minúsculas', () => {
    expect(normalizarEmail('  Pessoa.Ficticia@Exemplo.INVALID ')).toBe(
      'pessoa.ficticia@exemplo.invalid',
    );
  });

  it('recusa formatos inválidos', () => {
    for (const ruim of ['', 'semarroba', 'a@b', 'a@@b.c', 'a b@c.d', 'a@b..c', '@b.c', 'a@.c']) {
      expect(normalizarEmail(ruim), ruim).toBeUndefined();
    }
  });

  it('recusa caracteres de controle', () => {
    expect(normalizarEmail('a\u0000b@exemplo.invalid')).toBeUndefined();
  });

  it('aceita até 254 caracteres e recusa mais', () => {
    const base = `a@${[60, 60, 60, 60].map((n) => 'b'.repeat(n)).join('.')}`;
    const limite = `${base}.${'c'.repeat(TAMANHO_MAXIMO_EMAIL - base.length - 1)}`;
    expect(limite).toHaveLength(TAMANHO_MAXIMO_EMAIL);
    expect(normalizarEmail(limite)).toBe(limite);
    expect(normalizarEmail(`${limite}d`)).toBeUndefined();
  });

  it('recusa parte local acima de 64 caracteres', () => {
    expect(normalizarEmail(`${'a'.repeat(65)}@exemplo.invalid`)).toBeUndefined();
    expect(normalizarEmail(`${'a'.repeat(64)}@exemplo.invalid`)).toBeDefined();
  });
});
