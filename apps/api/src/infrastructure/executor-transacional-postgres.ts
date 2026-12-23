import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import {
  BancoIndisponivelError,
  ExecutorTransacional,
  type TransacaoBanco,
} from '../shared/executor-transacional.js';
import { ehUuid } from '../shared/uuid.js';

/** Nome da configuração de sessão lida pela política de RLS (ADR 0020, proposto). */
export const CONFIGURACAO_BARBEARIA = 'app.tenant_id';
/** Lida só pela política de leitura dos próprios vínculos (spec 0005). */
export const CONFIGURACAO_CONTA = 'app.conta_id';

const CODIGOS_INDISPONIVEL = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '57014', // query_canceled (statement_timeout)
  '53300', // too_many_connections
]);
const MENSAGEM_INDISPONIVEL =
  /timeout exceeded when trying to connect|connection terminated|query read timeout|connection timeout|terminating connection/i;

/** Falha de conexão ou de tempo (inclusive embrulhada em `cause`/`errors`), não erro de SQL. */
export function ehBancoIndisponivel(erro: unknown, profundidade = 0): boolean {
  if (profundidade > 4 || typeof erro !== 'object' || erro === null) return false;
  const { code, message, cause, errors } = erro as {
    code?: unknown;
    message?: unknown;
    cause?: unknown;
    errors?: unknown;
  };
  if (typeof code === 'string' && (CODIGOS_INDISPONIVEL.has(code) || code.startsWith('08'))) {
    return true;
  }
  if (typeof message === 'string' && MENSAGEM_INDISPONIVEL.test(message)) return true;
  if (ehBancoIndisponivel(cause, profundidade + 1)) return true;
  return Array.isArray(errors) && errors.some((e) => ehBancoIndisponivel(e, profundidade + 1));
}

export class PapelInseguroError extends Error {
  constructor() {
    super('papel_de_banco_inseguro: a aplicação não pode usar papel com SUPERUSER ou BYPASSRLS');
    this.name = 'PapelInseguroError';
  }
}

export class TransacaoAbortadaError extends Error {
  constructor() {
    super('transacao_abortada: o COMMIT virou ROLLBACK; nada foi gravado');
    this.name = 'TransacaoAbortadaError';
  }
}

export class BarbeariaInvalidaError extends Error {
  constructor() {
    super('barbearia_invalida: o identificador da barbearia deve ser um UUID');
    this.name = 'BarbeariaInvalidaError';
  }
}

export class ContaInvalidaError extends Error {
  constructor() {
    super('conta_invalida: o identificador da conta deve ser um UUID');
    this.name = 'ContaInvalidaError';
  }
}

/**
 * Implementação sobre `pg.Pool` com `pool.connect()` próprio (sem `db.transaction`), para controlar a
 * liberação: falha de BEGIN, de configuração, de COMMIT ou de ROLLBACK descarta a conexão
 * (`release(erro)`), que nunca volta ao pool em estado incerto.
 */
export class ExecutorTransacionalPostgres extends ExecutorTransacional {
  private papelVerificado: Promise<void> | undefined;

  constructor(private readonly pool: pg.Pool) {
    super();
  }

  comBarbearia<T>(
    barbeariaId: string,
    trabalho: (transacao: TransacaoBanco) => Promise<T>,
  ): Promise<T> {
    if (!ehUuid(barbeariaId)) return Promise.reject(new BarbeariaInvalidaError());
    return this.executar(barbeariaId, '', trabalho);
  }

  comConta<T>(contaId: string, trabalho: (transacao: TransacaoBanco) => Promise<T>): Promise<T> {
    if (!ehUuid(contaId)) return Promise.reject(new ContaInvalidaError());
    return this.executar('', contaId, trabalho);
  }

  semBarbearia<T>(trabalho: (transacao: TransacaoBanco) => Promise<T>): Promise<T> {
    return this.executar('', '', trabalho);
  }

  private async executar<T>(
    barbearia: string,
    conta: string,
    trabalho: (transacao: TransacaoBanco) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.executarNaTransacao(barbearia, conta, trabalho);
    } catch (erro) {
      // Ponto único: qualquer falha de conexão ou de tempo vira "banco indisponível" (503).
      if (ehBancoIndisponivel(erro)) throw new BancoIndisponivelError();
      throw erro;
    }
  }

  private async executarNaTransacao<T>(
    barbearia: string,
    conta: string,
    trabalho: (transacao: TransacaoBanco) => Promise<T>,
  ): Promise<T> {
    let cliente: pg.PoolClient;
    try {
      cliente = await this.pool.connect();
    } catch {
      // Qualquer falha ao obter conexão (recusada, tempo esgotado, DNS) é indisponibilidade.
      throw new BancoIndisponivelError();
    }
    // Conexão derrubada durante a transação emite 'error' no cliente; sem ouvinte derrubaria o processo.
    // O erro chega ao chamador pela consulta em andamento e a conexão é descartada abaixo.
    const ignorarErroDeConexao = (): void => undefined;
    cliente.on('error', ignorarErroDeConexao);
    let descartar: Error | undefined;
    // Falha do protocolo (BEGIN/configuração/COMMIT/ROLLBACK) deixa a conexão em estado incerto.
    const protocolo = async <R>(passo: () => Promise<R>): Promise<R> => {
      try {
        return await passo();
      } catch (erro) {
        descartar = erro instanceof Error ? erro : new Error('falha_de_protocolo_do_banco');
        throw erro;
      }
    };
    try {
      await protocolo(() => this.garantirPapelSeguro(cliente));
      await protocolo(() => cliente.query('BEGIN'));
      let resultado: T;
      try {
        await protocolo(() =>
          // As duas são sempre definidas (a não usada, vazia): políticas permissivas somam por OR.
          cliente.query('select set_config($1, $2, true), set_config($3, $4, true)', [
            CONFIGURACAO_BARBEARIA,
            barbearia,
            CONFIGURACAO_CONTA,
            conta,
          ]),
        );
        resultado = await trabalho(drizzle(cliente));
      } catch (erro) {
        if (descartar === undefined) {
          try {
            await cliente.query('ROLLBACK');
          } catch (erroRollback) {
            descartar =
              erroRollback instanceof Error ? erroRollback : new Error('falha_no_rollback');
          }
        }
        throw erro;
      }
      await protocolo(async () => {
        const fim = await cliente.query('COMMIT');
        // Transação abortada (erro SQL capturado pelo trabalho): o Postgres responde ROLLBACK sem erro.
        if (fim.command !== 'COMMIT') throw new TransacaoAbortadaError();
      });
      return resultado;
    } finally {
      cliente.off('error', ignorarErroDeConexao);
      cliente.release(descartar);
    }
  }

  /** Fail-closed: recusa (e só memoriza em caso de sucesso) papel com SUPERUSER ou BYPASSRLS. */
  private garantirPapelSeguro(cliente: pg.PoolClient): Promise<void> {
    if (!this.papelVerificado) {
      const verificacao = (async () => {
        const r = await cliente.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
          'select rolsuper, rolbypassrls from pg_roles where rolname = current_user',
        );
        const linha = r.rows[0];
        if (!linha || linha.rolsuper || linha.rolbypassrls) throw new PapelInseguroError();
      })();
      this.papelVerificado = verificacao;
      verificacao.catch(() => {
        if (this.papelVerificado === verificacao) this.papelVerificado = undefined;
      });
    }
    return this.papelVerificado;
  }
}

/** Usado quando `DATABASE_URL` não está definida: a API sobe, mas qualquer acesso falha. */
export class ExecutorTransacionalIndisponivel extends ExecutorTransacional {
  comBarbearia<T>(): Promise<T> {
    return Promise.reject(new BancoIndisponivelError());
  }

  comConta<T>(): Promise<T> {
    return Promise.reject(new BancoIndisponivelError());
  }

  semBarbearia<T>(): Promise<T> {
    return Promise.reject(new BancoIndisponivelError());
  }
}
