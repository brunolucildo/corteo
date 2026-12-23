import type { Papel } from '../../../shared/autenticacao/papel.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { RepositorioServico } from '../domain/repositorios.js';
import type { Servico } from '../domain/servico.js';
import { ItemNaoEncontradoError } from './erros.js';

export class ConsultarServico {
  constructor(private readonly servicos: RepositorioServico) {}

  /** Só o administrador vê serviço inativo (premissa P1 do plano 0006). */
  async executar(barbeariaId: string, papel: Papel, id: string): Promise<Servico> {
    const servico = ehUuid(id)
      ? await this.servicos.buscarPorId(barbeariaId, id.toLowerCase())
      : undefined;
    if (!servico || (!servico.ativo && papel !== 'administrador')) {
      throw new ItemNaoEncontradoError();
    }
    return servico;
  }
}
