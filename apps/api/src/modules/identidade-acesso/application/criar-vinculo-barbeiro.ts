import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { VinculoJaExisteError } from './erros.js';
import type { CadastroVinculoBarbeiro } from './portas.js';

export interface PedidoVinculoBarbeiro {
  /** Conta EXISTENTE que passa a ser barbeira. */
  contaId: string;
  barbeariaId: string;
  atorContaId: string;
}

/**
 * Contrato público do módulo (spec 0005, R10), sem rota própria. Quem chama abre
 * `comBarbearia(barbeariaId)`, já autorizou o ator como administrador e passa a transação: vínculo e
 * auditoria são confirmados ou desfeitos junto com o restante do que ela fizer.
 */
export class CriarVinculoBarbeiro {
  constructor(
    private readonly vinculos: CadastroVinculoBarbeiro,
    private readonly relogio: Relogio,
  ) {}

  /** Lança `VinculoJaExisteError` se já houver vínculo (nada muda; a transação segue utilizável). */
  async executar(
    tx: TransacaoBanco,
    pedido: PedidoVinculoBarbeiro,
  ): Promise<{ vinculoId: string }> {
    const criado = await this.vinculos.criar(tx, { ...pedido, criadoEm: this.relogio.agora() });
    if (!criado) throw new VinculoJaExisteError();
    return { vinculoId: criado.id };
  }
}
