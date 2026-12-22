import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { ExecutorTransacional, type TransacaoBanco } from '../shared/executor-transacional.js';

/** Nome da configuração de sessão lida pela política de RLS (ADR 0020, proposto). */
export const CONFIGURACAO_BARBEARIA = 'app.tenant_id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    if (!UUID.test(barbeariaId)) return Promise.reject(new BarbeariaInvalidaError());
    return this.executar(barbeariaId, trabalho);
  }

  semBarbearia<T>(trabalho: (transacao: TransacaoBanco) => Promise<T>): Promise<T> {
    return this.executar('', trabalho);
  }

  private async executar<T>(
    barbearia: string,
    trabalho: (transacao: TransacaoBanco) => Promise<T>,
  ): Promise<T> {
    const cliente = await this.pool.connect();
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
          cliente.query('select set_config($1, $2, true)', [CONFIGURACAO_BARBEARIA, barbearia]),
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
    return Promise.reject(new Error('banco_nao_configurado'));
  }

  semBarbearia<T>(): Promise<T> {
    return Promise.reject(new Error('banco_nao_configurado'));
  }
}
