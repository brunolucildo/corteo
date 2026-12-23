import type { TransacaoBanco } from '../../../shared/executor-transacional.js';

export interface ServicoResumido {
  id: string;
  nome: string;
  ativo: boolean;
}

/**
 * Contrato público do módulo (ADR 0003): outros módulos consultam serviços por aqui, sempre na
 * transação (`comBarbearia`) que eles mesmos abriram.
 */
export abstract class ServicosDaBarbearia {
  /**
   * Devolve, dentre `ids`, os serviços ativos da barbearia e os trava (`FOR SHARE`, em ordem de id):
   * nenhum deles é desativado antes do fim da transação.
   */
  abstract travarAtivos(tx: TransacaoBanco, barbeariaId: string, ids: string[]): Promise<string[]>;
  /** Os serviços da barbearia dentre `ids`, ativos ou não, em ordem de nome. */
  abstract resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ServicoResumido[]>;
}
