import { jwtVerify, SignJWT } from 'jose';
import { TokenAcesso, type DadosToken } from '../application/portas.js';
import { DURACAO_ACESSO_SEGUNDOS } from '../domain/sessao.js';

export const EMISSOR_JWT = 'corteo-api';
export const PUBLICO_JWT = 'corteo';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * JWT HS256 fixo (o algoritmo nunca vem do cabeçalho do token), com `sub` = conta e `sid` = sessão.
 * `iat`/`exp` e a checagem de prazo usam o relógio injetado. O segredo vem de `JWT_SEGREDO` (mínimo
 * de 32 bytes, validado em `main.ts`); sem ele, qualquer uso falha em vez de aceitar tokens.
 */
export class TokenAcessoJose extends TokenAcesso {
  constructor(private readonly segredo: string | undefined) {
    super();
  }

  private chave(): Uint8Array {
    const bytes = new TextEncoder().encode(this.segredo ?? '');
    if (bytes.length < 32) throw new Error('jwt_segredo_invalido');
    return bytes;
  }

  async emitir(dados: DadosToken, agora: Date): Promise<{ token: string; expiraEm: Date }> {
    const emitidoEm = Math.floor(agora.getTime() / 1000);
    const expira = emitidoEm + DURACAO_ACESSO_SEGUNDOS;
    const token = await new SignJWT({ sid: dados.sessaoId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(dados.contaId)
      .setIssuer(EMISSOR_JWT)
      .setAudience(PUBLICO_JWT)
      .setIssuedAt(emitidoEm)
      .setExpirationTime(expira)
      .sign(this.chave());
    return { token, expiraEm: new Date(expira * 1000) };
  }

  async validar(
    token: string,
    agora: Date,
  ): Promise<(DadosToken & { expiraEm: Date }) | undefined> {
    const chave = this.chave();
    try {
      const { payload } = await jwtVerify(token, chave, {
        algorithms: ['HS256'],
        issuer: EMISSOR_JWT,
        audience: PUBLICO_JWT,
        currentDate: agora,
        requiredClaims: ['sub', 'sid', 'iat', 'exp'],
      });
      const { sub, sid, exp } = payload as { sub?: unknown; sid?: unknown; exp?: unknown };
      if (typeof sub !== 'string' || typeof sid !== 'string') return undefined;
      if (typeof exp !== 'number') return undefined;
      if (!UUID.test(sub) || !UUID.test(sid)) return undefined;
      return { contaId: sub, sessaoId: sid, expiraEm: new Date(exp * 1000) };
    } catch {
      return undefined;
    }
  }
}
