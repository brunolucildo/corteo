import { createHash, randomBytes } from 'node:crypto';
import { GeradorTokenRedefinicao, type TokenRedefinicaoGerado } from '../application/portas.js';

const FORMATO = /^[A-Za-z0-9_-]{43}$/; // 32 bytes em base64url, sem preenchimento

/**
 * Token de redefinição de 32 bytes aleatórios (256 bits); só o SHA-256 vai ao banco. Com essa
 * entropia o hash rápido basta: não há o que adivinhar por força bruta (diferente de uma senha).
 */
export class GeradorTokenRedefinicaoCripto extends GeradorTokenRedefinicao {
  gerar(): TokenRedefinicaoGerado {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashDe(token) };
  }

  hashDe(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  formatoValido(token: string): boolean {
    return FORMATO.test(token);
  }
}
