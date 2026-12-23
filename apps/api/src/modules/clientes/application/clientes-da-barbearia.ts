import type { TransacaoBanco } from '../../../shared/executor-transacional.js';

/** Do cliente, a agenda recebe o identificador e o nome, e nada mais (spec 0011, R11). */
export interface ClienteParaAgenda {
  id: string;
  nome: string;
}

/**
 * Contrato público do módulo (ADR 0003): outros módulos consultam clientes por aqui, sempre na
 * transação (`comBarbearia`) que eles mesmos abriram.
 */
export abstract class ClientesDaBarbearia {
  /** `true` se o cliente existe e está ativo; a linha fica travada (`FOR SHARE`) até o fim. */
  abstract travarAtivo(tx: TransacaoBanco, barbeariaId: string, id: string): Promise<boolean>;
  /** Como `travarAtivo`, sem trava: para consultas (spec 0012). */
  abstract estaAtivo(tx: TransacaoBanco, barbeariaId: string, id: string): Promise<boolean>;
  /** O cadastro ligado à conta, ativo ou não. */
  abstract idDaConta(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
  ): Promise<string | undefined>;
  abstract resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ClienteParaAgenda[]>;
}
