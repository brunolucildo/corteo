import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerTrustProxy, validarSegredos } from './configuracao.js';

const ok = 'x'.repeat(32);

describe('validarSegredos', () => {
  it('aceita segredos com 32 bytes ou mais', () => {
    expect(() => validarSegredos({ JWT_SEGREDO: ok, LIMITE_SEGREDO: ok })).not.toThrow();
  });

  it('recusa ausente, vazio e curto, citando só o nome da variável', () => {
    const curto = 'segredo-curto-fictício';
    expect(() => validarSegredos({ LIMITE_SEGREDO: ok })).toThrow(/JWT_SEGREDO não definida/);
    expect(() => validarSegredos({ JWT_SEGREDO: '  ', LIMITE_SEGREDO: ok })).toThrow(
      /JWT_SEGREDO não definida/,
    );
    try {
      validarSegredos({ JWT_SEGREDO: curto, LIMITE_SEGREDO: ok });
      expect.unreachable();
    } catch (erro) {
      expect((erro as Error).message).toMatch(/JWT_SEGREDO com menos de 32 bytes/);
      expect((erro as Error).message).not.toContain(curto);
    }
  });

  it('recusa valor no formato placeholder <...>, citando só o nome (placeholders reais do .env.example)', () => {
    const exemplo = readFileSync(new URL('../../../../.env.example', import.meta.url), 'utf8');
    const lido = (nome: string): string => {
      const valor = new RegExp(`^${nome}=(.*)$`, 'm').exec(exemplo)?.[1];
      if (valor === undefined) throw new Error(`${nome} ausente do .env.example`);
      return valor.trim();
    };
    const jwt = lido('JWT_SEGREDO');
    const limite = lido('LIMITE_SEGREDO');
    expect(Buffer.byteLength(jwt, 'utf8')).toBeGreaterThanOrEqual(32);
    expect(Buffer.byteLength(limite, 'utf8')).toBeGreaterThanOrEqual(32);
    try {
      validarSegredos({ JWT_SEGREDO: jwt, LIMITE_SEGREDO: limite });
      expect.unreachable();
    } catch (erro) {
      const mensagem = (erro as Error).message;
      expect(mensagem).toMatch(/JWT_SEGREDO.*placeholder/);
      expect(mensagem).toMatch(/LIMITE_SEGREDO.*placeholder/);
      expect(mensagem).not.toContain(jwt);
      expect(mensagem).not.toContain(limite);
    }
    expect(() => validarSegredos({ JWT_SEGREDO: ok, LIMITE_SEGREDO: ok })).not.toThrow();
  });

  it('mede bytes, não caracteres', () => {
    // 16 caracteres de 2 bytes = 32 bytes
    expect(() =>
      validarSegredos({ JWT_SEGREDO: 'é'.repeat(16), LIMITE_SEGREDO: ok }),
    ).not.toThrow();
    expect(() => validarSegredos({ JWT_SEGREDO: 'é'.repeat(15), LIMITE_SEGREDO: ok })).toThrow();
  });
});

describe('lerTrustProxy', () => {
  it('fica desligado por padrão (ausente, vazio ou false)', () => {
    expect(lerTrustProxy({})).toBe(false);
    expect(lerTrustProxy({ TRUST_PROXY: '' })).toBe(false);
    expect(lerTrustProxy({ TRUST_PROXY: 'FALSE' })).toBe(false);
  });

  it('aceita true e um número de saltos', () => {
    expect(lerTrustProxy({ TRUST_PROXY: 'true' })).toBe(true);
    expect(lerTrustProxy({ TRUST_PROXY: '1' })).toBe(1);
    expect(lerTrustProxy({ TRUST_PROXY: ' 2 ' })).toBe(2);
  });

  it('recusa qualquer outro valor (não liga a confiança por engano)', () => {
    for (const valor of ['0', '-1', 'sim', 'loopback', '1.5', '1000']) {
      expect(() => lerTrustProxy({ TRUST_PROXY: valor })).toThrow(/TRUST_PROXY/);
    }
  });
});
