import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { LeituraNomeDaConta } from './portas.js';

/**
 * Contrato público do módulo (spec 0009): só o nome, e só de conta com vínculo na barbearia. Roda na
 * transação de quem chama (`comBarbearia`), sem abrir outra conexão nem devolver o e-mail.
 */
export class ConsultarNomeDaConta {
  constructor(private readonly leitura: LeituraNomeDaConta) {}

  executar(
    tx: TransacaoBanco,
    pedido: { barbeariaId: string; contaId: string },
  ): Promise<string | undefined> {
    return this.leitura.ler(tx, pedido.barbeariaId, pedido.contaId);
  }
}
