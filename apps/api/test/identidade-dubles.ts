// Dublês das portas de aplicação de `identidade-acesso`, para testes unitários que não podem
// importar a camada de infraestrutura (regras de dependência).
import { createHash } from 'node:crypto';
import {
  GeradorRefresh,
  TokenAcesso,
  type DadosToken,
  type RefreshGerado,
} from '../src/modules/identidade-acesso/application/portas.js';

export class TokenAcessoFalso extends TokenAcesso {
  emitir(dados: DadosToken, agora: Date): Promise<{ token: string; expiraEm: Date }> {
    return Promise.resolve({
      token: `acesso.${dados.contaId}.${dados.sessaoId}`,
      expiraEm: new Date(agora.getTime() + 15 * 60 * 1000),
    });
  }

  validar(token: string): Promise<DadosToken | undefined> {
    const [, contaId, sessaoId] = token.split('.');
    return Promise.resolve(contaId && sessaoId ? { contaId, sessaoId } : undefined);
  }
}

/** Refresh determinístico de 43 caracteres: `r` + contador. */
export class GeradorRefreshFalso extends GeradorRefresh {
  private contador = 0;

  gerar(): RefreshGerado {
    this.contador += 1;
    const token = `r${String(this.contador).padStart(42, '0')}`;
    return { token, hash: this.hashDe(token) };
  }

  hashDe(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  formatoValido(token: string): boolean {
    return /^r[0-9]{42}$/.test(token);
  }
}
