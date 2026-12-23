import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { decidirVinculoBarbeiro, ehAdministradorAtivo } from '../domain/vinculo-barbeiro.js';
import type { VinculoDoBarbeiro } from './portas.js';

export interface PedidoVinculoBarbeiro {
  /** Conta EXISTENTE que passa a ser barbeira. */
  contaId: string;
  barbeariaId: string;
  atorContaId: string;
}

export type ResultadoGarantiaVinculo =
  'garantido' | 'papel_incompativel' | 'ja_vinculada' | 'ator_sem_permissao';

/**
 * Contrato público do módulo (spec 0007), sem rota própria: deixa a conta com vínculo ativo de
 * barbeiro. Quem chama abre `comBarbearia(barbeariaId)` e passa a transação; vínculo e auditoria são
 * confirmados ou desfeitos junto com o restante. O ator é reconfirmado como administrador sob trava.
 */
export class GarantirVinculoBarbeiro {
  constructor(
    private readonly vinculos: VinculoDoBarbeiro,
    private readonly relogio: Relogio,
  ) {}

  async executar(
    tx: TransacaoBanco,
    pedido: PedidoVinculoBarbeiro,
  ): Promise<ResultadoGarantiaVinculo> {
    const { barbeariaId, contaId, atorContaId } = pedido;
    const travados = await this.vinculos.travar(tx, barbeariaId, [atorContaId, contaId]);
    if (!ehAdministradorAtivo(travados.find((v) => v.contaId === atorContaId))) {
      return 'ator_sem_permissao';
    }
    const atual = travados.find((v) => v.contaId === contaId);
    const decisao = decidirVinculoBarbeiro(atual);
    if (decisao === 'papel_incompativel') return 'papel_incompativel';
    const agora = this.relogio.agora();
    if (decisao === 'criar') {
      const criado = await this.vinculos.criar(tx, { ...pedido, criadoEm: agora });
      return criado ? 'garantido' : 'ja_vinculada';
    }
    if (decisao === 'reativar' && atual) {
      await this.vinculos.definirAtivo(tx, {
        vinculoId: atual.id,
        barbeariaId,
        ativo: true,
        atorContaId,
        agora,
      });
    }
    return 'garantido';
  }
}
