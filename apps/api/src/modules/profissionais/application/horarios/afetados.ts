import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';

export interface AgendamentoAfetado {
  id: string;
  inicio: Date;
}

/**
 * Agendamentos que uma exceção nova cobre (spec 0014, R15). A porta mora aqui e é implementada por
 * `agendamentos`, que já depende deste módulo: assim não há ciclo.
 */
export abstract class AgendamentosAfetados {
  /**
   * Agendados e confirmados do profissional que cruzam `[de, ate)`, por início. Lida na transação da
   * exceção, com o profissional já travado.
   */
  abstract noPeriodo(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    de: Date,
    ate: Date,
  ): Promise<AgendamentoAfetado[]>;
}
