import { SignJWT, decodeJwt, decodeProtectedHeader } from 'jose';
import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { EMISSOR_JWT, PUBLICO_JWT, TokenAcessoJose } from './token-acesso-jose.js';

const SEGREDO = 'segredo-de-teste-ficticio-com-mais-de-32-bytes';
const DADOS = {
  contaId: '11111111-1111-4111-8111-111111111111',
  sessaoId: '22222222-2222-4222-8222-222222222222',
};

describe('TokenAcessoJose', () => {
  const tokens = new TokenAcessoJose(SEGREDO);
  const relogio = new RelogioFixo();

  it('emite HS256 com sub, sid, iss, aud, iat e exp de 15 minutos pelo relógio injetado', async () => {
    const { token, expiraEm } = await tokens.emitir(DADOS, relogio.agora());
    const claims = decodeJwt(token);
    const iat = Math.floor(relogio.agora().getTime() / 1000);
    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(claims).toEqual({
      sub: DADOS.contaId,
      sid: DADOS.sessaoId,
      iss: EMISSOR_JWT,
      aud: PUBLICO_JWT,
      iat,
      exp: iat + 900,
    });
    expect(expiraEm.getTime()).toBe((iat + 900) * 1000);
  });

  it('valida dentro do prazo e recusa no instante de expiração', async () => {
    const { token, expiraEm } = await tokens.emitir(DADOS, relogio.agora());
    expect(await tokens.validar(token, relogio.agora())).toEqual({ ...DADOS, expiraEm });
    expect(await tokens.validar(token, new Date(relogio.agora().getTime() + 899_000))).toEqual({
      ...DADOS,
      expiraEm,
    });
    expect(await tokens.validar(token, new Date(relogio.agora().getTime() + 900_000))).toBe(
      undefined,
    );
  });

  it('recusa assinatura de outro segredo, adulteração e lixo', async () => {
    const { token } = await tokens.emitir(DADOS, relogio.agora());
    const outro = new TokenAcessoJose('outro-segredo-de-teste-ficticio-com-32-bytes!');
    expect(await outro.validar(token, relogio.agora())).toBeUndefined();
    const [h, p, s] = token.split('.');
    expect(await tokens.validar(`${h}.${p}x.${s}`, relogio.agora())).toBeUndefined();
    expect(await tokens.validar('lixo', relogio.agora())).toBeUndefined();
  });

  it('recusa HS512, alg none, emissor e público trocados e claims ausentes', async () => {
    const chave = new TextEncoder().encode(SEGREDO);
    const iat = Math.floor(relogio.agora().getTime() / 1000);
    const base = (alg: string) =>
      new SignJWT({ sid: DADOS.sessaoId })
        .setProtectedHeader({ alg })
        .setSubject(DADOS.contaId)
        .setIssuer(EMISSOR_JWT)
        .setAudience(PUBLICO_JWT)
        .setIssuedAt(iat)
        .setExpirationTime(iat + 900);
    expect(await tokens.validar(await base('HS512').sign(chave), relogio.agora())).toBeUndefined();
    const semAssinatura = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: DADOS.contaId, sid: DADOS.sessaoId }),
    ).toString('base64url')}.`;
    expect(await tokens.validar(semAssinatura, relogio.agora())).toBeUndefined();
    const emissorErrado = await base('HS256').setIssuer('outro').sign(chave);
    expect(await tokens.validar(emissorErrado, relogio.agora())).toBeUndefined();
    const publicoErrado = await base('HS256').setAudience('outro').sign(chave);
    expect(await tokens.validar(publicoErrado, relogio.agora())).toBeUndefined();
    const semSid = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(DADOS.contaId)
      .setIssuer(EMISSOR_JWT)
      .setAudience(PUBLICO_JWT)
      .setIssuedAt(iat)
      .setExpirationTime(iat + 900)
      .sign(chave);
    expect(await tokens.validar(semSid, relogio.agora())).toBeUndefined();
  });

  it('sem segredo válido, emitir e validar falham em vez de aceitar tokens', async () => {
    for (const segredo of [undefined, 'curto']) {
      const sem = new TokenAcessoJose(segredo);
      await expect(sem.emitir(DADOS, relogio.agora())).rejects.toThrow('jwt_segredo_invalido');
      await expect(sem.validar('a.b.c', relogio.agora())).rejects.toThrow('jwt_segredo_invalido');
    }
  });
});
