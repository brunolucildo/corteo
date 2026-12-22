import { createHash, randomBytes } from 'node:crypto';
import { GeradorRefresh, type RefreshGerado } from '../application/portas.js';

const FORMATO = /^[A-Za-z0-9_-]{43}$/; // 32 bytes em base64url, sem preenchimento

/** Refresh opaco de 32 bytes aleatórios; só o SHA-256 vai ao banco (o token já tem entropia plena). */
export class GeradorRefreshCripto extends GeradorRefresh {
  gerar(): RefreshGerado {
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
