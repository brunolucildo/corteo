import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type { Categoria } from '../domain/categoria.js';
import type { ConsultaCategorias, Pagina, RepositorioCategoria } from '../domain/repositorios.js';
import { FiltroRestritoError } from './erros.js';

export { ORDENACOES_CATEGORIA } from '../domain/repositorios.js';

export class ListarCategorias {
  constructor(private readonly categorias: RepositorioCategoria) {}

  /** Sem papel informado, vale o de menor privilégio. */
  async executar(
    barbeariaId: string,
    consulta: ConsultaCategorias,
    papel: Papel = 'cliente',
  ): Promise<Pagina<Categoria> & Paginacao> {
    if ((consulta.estado ?? 'ativos') !== 'ativos' && papel !== 'administrador') {
      throw new FiltroRestritoError();
    }
    const { itens, total } = await this.categorias.listarAtivas(barbeariaId, consulta);
    return { itens, total, pagina: consulta.pagina, tamanho: consulta.tamanho };
  }
}
