import {
  ResolvedorVinculo,
  type VinculoResolvido,
} from '../../../shared/autenticacao/resolvedor-vinculo.js';
import { RepositorioVinculo } from '../domain/repositorios.js';

/** Sem cache: desativar um vínculo vale já na próxima requisição (spec 0005, R7). */
export class ResolverVinculo extends ResolvedorVinculo {
  constructor(private readonly vinculos: RepositorioVinculo) {
    super();
  }

  async resolver(contaId: string, barbeariaId: string): Promise<VinculoResolvido | undefined> {
    const vinculo = await this.vinculos.buscarAtivo(contaId, barbeariaId);
    return vinculo && { vinculoId: vinculo.id, barbeariaId, papel: vinculo.papel };
  }
}
