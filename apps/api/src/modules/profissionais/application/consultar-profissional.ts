import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { ehUuid } from '../../../shared/uuid.js';
import { ProfissionalNaoEncontradoError } from './erros.js';
import type { RepositorioProfissional } from './portas.js';
import type { ProfissionalVisto, VisaoDeProfissionais } from './visao.js';

export class ConsultarProfissional {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly visao: VisaoDeProfissionais,
  ) {}

  /** Só o administrador vê profissional inativo. */
  async executar(barbeariaId: string, papel: Papel, id: string): Promise<ProfissionalVisto> {
    if (!ehUuid(id)) throw new ProfissionalNaoEncontradoError();
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const achado = await this.profissionais.buscarPorId(tx, barbeariaId, id.toLowerCase());
      if (!achado || (!achado.ativo && papel !== 'administrador')) {
        throw new ProfissionalNaoEncontradoError();
      }
      return this.visao.montarUm(tx, barbeariaId, achado, papel);
    });
  }
}
