import { describe, expect, it } from 'vitest';
import { CUSTO_ARGON2, HashSenhaArgon2 } from './hash-senha-argon2.js';

describe('HashSenhaArgon2 (m=19456 KiB, t=2, p=1)', () => {
  const hash = new HashSenhaArgon2();

  it('gera PHC argon2id com os parâmetros confirmados e sal aleatório', async () => {
    const a = await hash.gerar('Senha-Ficticia1');
    const b = await hash.gerar('Senha-Ficticia1');
    expect(CUSTO_ARGON2).toEqual({ memoriaKiB: 19456, iteracoes: 2, paralelismo: 1 });
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain('Senha-Ficticia1');
  });

  it('verifica a senha certa e recusa a errada', async () => {
    const h = await hash.gerar('Senha-Ficticia1');
    expect(await hash.verificar('Senha-Ficticia1', h)).toBe(true);
    expect(await hash.verificar('Senha-Ficticia2', h)).toBe(false);
  });

  it('confere o vetor de referência do RFC 9106 (Argon2id)', async () => {
    // Prova que o hash é Argon2id padrão (compatível com outras bibliotecas), não uma variante.
    const { argon2Sync } = await import('node:crypto');
    const tag = argon2Sync('argon2id', {
      message: Buffer.alloc(32, 0x01),
      nonce: Buffer.alloc(16, 0x02),
      secret: Buffer.alloc(8, 0x03),
      associatedData: Buffer.alloc(12, 0x04),
      parallelism: 4,
      tagLength: 32,
      memory: 32,
      passes: 3,
    });
    expect(tag.toString('hex')).toBe(
      '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
    );
  });

  it('hash malformado ou adulterado dá false, sem lançar', async () => {
    for (const ruim of [
      '',
      'x',
      '$argon2id$v=19$m=1,t=1,p=1$a$b',
      '$argon2i$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAA',
    ]) {
      expect(await hash.verificar('qualquer', ruim)).toBe(false);
    }
    // custo absurdo declarado no hash é recusado antes de derivar
    expect(
      await hash.verificar(
        'x',
        '$argon2id$v=19$m=9999999,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      ),
    ).toBe(false);
  });

  it('hash fictício tem os mesmos parâmetros e é memorizado', async () => {
    const f1 = await hash.hashFicticio();
    const f2 = await hash.hashFicticio();
    expect(f1).toBe(f2);
    expect(f1).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });
});
