// Dublês das portas de aplicação de `identidade-acesso`, para testes unitários que não podem
// importar a camada de infraestrutura (regras de dependência).
import { createHash } from 'node:crypto';
import {
  EnviadorEmail,
  GeradorRefresh,
  GeradorTokenRedefinicao,
  TokenAcesso,
  type DadosToken,
  type MensagemEmail,
  type RefreshGerado,
  type TokenRedefinicaoGerado,
} from '../src/modules/identidade-acesso/application/portas.js';
import { TrabalhoSegundoPlano } from '../src/shared/trabalho-segundo-plano.js';

export class TokenAcessoFalso extends TokenAcesso {
  emitir(dados: DadosToken, agora: Date): Promise<{ token: string; expiraEm: Date }> {
    return Promise.resolve({
      token: `acesso.${dados.contaId}.${dados.sessaoId}`,
      expiraEm: new Date(agora.getTime() + 15 * 60 * 1000),
    });
  }

  validar(token: string): Promise<(DadosToken & { expiraEm: Date }) | undefined> {
    const [, contaId, sessaoId] = token.split('.');
    const expiraEm = new Date('2999-01-01T00:00:00.000Z');
    return Promise.resolve(contaId && sessaoId ? { contaId, sessaoId, expiraEm } : undefined);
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

/** Token de redefinição determinístico de 43 caracteres: `t` + contador. */
export class GeradorTokenRedefinicaoFalso extends GeradorTokenRedefinicao {
  private contador = 0;

  gerar(): TokenRedefinicaoGerado {
    this.contador += 1;
    const token = `t${String(this.contador).padStart(42, '0')}`;
    return { token, hash: this.hashDe(token) };
  }

  hashDe(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  formatoValido(token: string): boolean {
    return /^t[0-9]{42}$/.test(token);
  }
}

/** E-mail em memória: guarda o que seria enviado; `atrasoMs` simula provedor lento; `falhar` simula erro. */
export class EnviadorEmailMemoria extends EnviadorEmail {
  readonly enviados: MensagemEmail[] = [];
  atrasoMs = 0;
  falhar: Error | undefined;

  async enviar(mensagem: MensagemEmail): Promise<void> {
    if (this.atrasoMs > 0) await new Promise((r) => setTimeout(r, this.atrasoMs));
    if (this.falhar) throw this.falhar;
    this.enviados.push(mensagem);
  }
}

/** Segundo plano para testes unitários (sem importar infraestrutura): mesma semântica, sem log. */
export class TrabalhoSegundoPlanoFalso extends TrabalhoSegundoPlano {
  private readonly pendentes = new Set<Promise<void>>();
  readonly falhas: Array<{ tarefa: string; tipoErro: string; correlationId: string }> = [];

  disparar(nome: string, correlationId: string, tarefa: () => Promise<void>): void {
    const pendente = new Promise<void>((resolver) => {
      setImmediate(() => {
        void tarefa()
          .catch((erro: unknown) => {
            this.falhas.push({
              tarefa: nome,
              tipoErro: erro instanceof Error ? erro.name : 'desconhecido',
              correlationId,
            });
          })
          .finally(resolver);
      });
    });
    this.pendentes.add(pendente);
    void pendente.finally(() => this.pendentes.delete(pendente));
  }

  async aguardarTodos(): Promise<void> {
    while (this.pendentes.size > 0) await Promise.allSettled([...this.pendentes]);
  }
}
