import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerTrustProxy, validarConfiguracaoEmail, validarSegredos } from './configuracao.js';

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

function sem(env: Record<string, string>, chave: string): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter(([nome]) => nome !== chave));
}

describe('validarConfiguracaoEmail (spec 0004)', () => {
  const captura = {
    EMAIL_ADAPTADOR: 'captura',
    EMAIL_CAPTURA_DIR: '.email-captura',
    WEB_ORIGEM: 'http://localhost:3001',
  };
  const resend = {
    EMAIL_ADAPTADOR: 'resend',
    RESEND_API_KEY: 'chave-ficticia',
    EMAIL_REMETENTE: 'Corteo <nao-responda@exemplo.invalid>',
    WEB_ORIGEM: 'https://corteo.exemplo.invalid',
  };

  it('aceita captura em desenvolvimento e resend completo', () => {
    expect(() => validarConfiguracaoEmail(captura)).not.toThrow();
    expect(() => validarConfiguracaoEmail({ ...resend, NODE_ENV: 'production' })).not.toThrow();
  });

  it('recusa EMAIL_ADAPTADOR ausente, vazio ou inválido', () => {
    const semAdaptador = sem(captura, 'EMAIL_ADAPTADOR');
    expect(() => validarConfiguracaoEmail(semAdaptador)).toThrow(/EMAIL_ADAPTADOR não definida/);
    expect(() => validarConfiguracaoEmail({ ...captura, EMAIL_ADAPTADOR: ' ' })).toThrow(
      /EMAIL_ADAPTADOR não definida/,
    );
    expect(() => validarConfiguracaoEmail({ ...captura, EMAIL_ADAPTADOR: 'smtp' })).toThrow(
      /EMAIL_ADAPTADOR inválida/,
    );
  });

  it('recusa captura em produção e captura sem diretório', () => {
    expect(() => validarConfiguracaoEmail({ ...captura, NODE_ENV: 'production' })).toThrow(
      /captura não é permitida em produção/,
    );
    expect(() => validarConfiguracaoEmail({ ...captura, EMAIL_CAPTURA_DIR: '' })).toThrow(
      /EMAIL_CAPTURA_DIR não definida/,
    );
  });

  it('resend exige chave e remetente (placeholder <...> conta como ausente), sem citar valores', () => {
    expect(() => validarConfiguracaoEmail({ ...resend, RESEND_API_KEY: undefined })).toThrow(
      /RESEND_API_KEY não definida/,
    );
    try {
      validarConfiguracaoEmail({ ...resend, EMAIL_REMETENTE: '<defina-o-remetente>' });
      expect.unreachable();
    } catch (erro) {
      expect((erro as Error).message).toMatch(/EMAIL_REMETENTE não definida/);
      expect((erro as Error).message).not.toContain('chave-ficticia');
    }
  });

  it('WEB_ORIGEM é obrigatória e precisa ser uma origem http(s) sem caminho; https em produção', () => {
    const semOrigem = sem(captura, 'WEB_ORIGEM');
    expect(() => validarConfiguracaoEmail(semOrigem)).toThrow(/WEB_ORIGEM não definida/);
    for (const invalida of [
      'localhost:3001',
      'ftp://x.invalid',
      'http://x.invalid/caminho',
      'http://x.invalid/',
    ]) {
      expect(
        () => validarConfiguracaoEmail({ ...captura, WEB_ORIGEM: invalida }),
        invalida,
      ).toThrow(/WEB_ORIGEM deve ser uma origem/);
    }
    expect(() =>
      validarConfiguracaoEmail({
        ...resend,
        NODE_ENV: 'production',
        WEB_ORIGEM: 'http://x.invalid',
      }),
    ).toThrow(/https em produção/);
  });
});
