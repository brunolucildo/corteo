import type { Papel } from '../../../shared/autenticacao/papel.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { Categoria } from '../domain/categoria.js';
import type { RepositorioCategoria } from '../domain/repositorios.js';
import { ItemNaoEncontradoError } from './erros.js';

export class ConsultarCategoria {
  constructor(private readonly categorias: RepositorioCategoria) {}

  /** Só o administrador vê categoria inativa. */
  async executar(barbeariaId: string, papel: Papel, id: string): Promise<Categoria> {
    const categoria = ehUuid(id)
      ? await this.categorias.buscarPorId(barbeariaId, id.toLowerCase())
      : undefined;
    if (!categoria || (!categoria.ativa && papel !== 'administrador')) {
      throw new ItemNaoEncontradoError();
    }
    return categoria;
  }
}
