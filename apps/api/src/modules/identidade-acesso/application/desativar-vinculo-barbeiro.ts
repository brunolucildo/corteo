import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehAdministradorAtivo } from '../domain/vinculo-barbeiro.js';
import type { PedidoVinculoBarbeiro } from './garantir-vinculo-barbeiro.js';
import type { VinculoDoBarbeiro } from './portas.js';

/**
 * Contrato público do módulo (spec 0007): desativa o vínculo da conta só se ele ainda for de barbeiro
 * e estiver ativo (quem teve o papel trocado não é tocado). Mesma transação de quem chama.
 */
export class DesativarVinculoBarbeiro {
  constructor(
    private readonly vinculos: VinculoDoBarbeiro,
    private readonly relogio: Relogio,
  ) {}

  async executar(
    tx: TransacaoBanco,
    { barbeariaId, contaId, atorContaId }: PedidoVinculoBarbeiro,
  ): Promise<'concluido' | 'ator_sem_permissao'> {
    const travados = await this.vinculos.travar(tx, barbeariaId, [atorContaId, contaId]);
    if (!ehAdministradorAtivo(travados.find((v) => v.contaId === atorContaId))) {
      return 'ator_sem_permissao';
    }
    const atual = travados.find((v) => v.contaId === contaId);
    if (atual && atual.papel === 'barbeiro' && atual.ativo) {
      await this.vinculos.definirAtivo(tx, {
        vinculoId: atual.id,
        barbeariaId,
        ativo: false,
        atorContaId,
        agora: this.relogio.agora(),
      });
    }
    return 'concluido';
  }
}
