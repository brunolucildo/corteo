import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Alça de banco válida só dentro de uma transação aberta pelo executor. `transaction` é omitido:
 * transação/savepoint aninhado não é permitido por esta alça.
 */
export type TransacaoBanco = Omit<NodePgDatabase, 'transaction'>;

/**
 * Banco inalcançável (conexão recusada, derrubada ou com tempo esgotado). Ponto único de tradução:
 * o `FiltroProblema` a devolve como 503, sem detalhe interno e sem retry no servidor.
 */
export class BancoIndisponivelError extends Error {
  constructor() {
    super('banco_indisponivel');
    this.name = 'BancoIndisponivelError';
  }
}

/**
 * Unidade de trabalho transacional: o ÚNICO caminho de acesso do papel de aplicação ao banco
 * (ADR 0004, spec 0002). A barbearia e a conta valem só dentro da transação (`set_config(..., true)`);
 * sem barbearia definida, a política de isolamento da RLS devolve zero linhas.
 */
export abstract class ExecutorTransacional {
  /** `barbeariaId` precisa ser um UUID; qualquer outro valor é recusado antes de tocar o banco. */
  abstract comBarbearia<T>(
    barbeariaId: string,
    trabalho: (transacao: TransacaoBanco) => Promise<T>,
  ): Promise<T>;

  /**
   * Sem barbearia, com a conta: só para ler os próprios vínculos antes de haver barbearia escolhida
   * (spec 0005). `contaId` precisa ser um UUID e deve vir do token, nunca da entrada da requisição.
   */
  abstract comConta<T>(
    contaId: string,
    trabalho: (transacao: TransacaoBanco) => Promise<T>,
  ): Promise<T>;

  /** Para contratos internos sem tenant (ex.: consulta da barbearia por código). */
  abstract semBarbearia<T>(trabalho: (transacao: TransacaoBanco) => Promise<T>): Promise<T>;
}
