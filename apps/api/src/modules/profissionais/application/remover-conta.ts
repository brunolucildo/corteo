import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { DesativarVinculoBarbeiro } from '../../identidade-acesso/index.js';
import { AtorSemPermissaoError, ProfissionalNaoEncontradoError } from './erros.js';
import type { ContaDoProfissional, RepositorioProfissional } from './portas.js';

export class RemoverConta {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly contas: ContaDoProfissional,
    private readonly desativarVinculo: DesativarVinculoBarbeiro,
    private readonly relogio: Relogio,
  ) {}

  /** Sem conta associada, não faz nada (nem audita). O profissional não é apagado. */
  async executar(pedido: { barbeariaId: string; atorContaId: string; id: string }): Promise<void> {
    const { barbeariaId, atorContaId } = pedido;
    if (!ehUuid(pedido.id)) throw new ProfissionalNaoEncontradoError();
    const id = pedido.id.toLowerCase();
    await this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Ordem das travas: profissional, depois vínculos.
      const atual = await this.profissionais.travar(tx, barbeariaId, id);
      if (!atual) throw new ProfissionalNaoEncontradoError();
      const { contaId } = atual;
      if (contaId === null) return;
      const resultado = await this.desativarVinculo.executar(tx, {
        contaId,
        barbeariaId,
        atorContaId,
      });
      if (resultado === 'ator_sem_permissao') throw new AtorSemPermissaoError();
      const agora = this.relogio.agora();
      await this.contas.definir(tx, barbeariaId, id, null, agora);
      await this.profissionais.auditar(tx, barbeariaId, {
        acao: 'profissional.conta_removida',
        profissionalId: id,
        atorContaId,
        contaId,
        ocorridaEm: agora,
      });
    });
  }
}
