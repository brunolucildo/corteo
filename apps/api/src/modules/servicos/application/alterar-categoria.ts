import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import { validarAlteracaoCategoria, type Categoria } from '../domain/categoria.js';
import type { AlteracaoCategoria } from '../domain/repositorios.js';
import {
  CategoriaComServicosAtivosError,
  ItemNaoEncontradoError,
  NomeDuplicadoError,
} from './erros.js';

export class AlterarCategoria {
  constructor(
    private readonly categorias: AlteracaoCategoria,
    private readonly relogio: Relogio,
  ) {}

  async executar(
    barbeariaId: string,
    id: string,
    entrada: { nome?: unknown; ativa?: unknown },
  ): Promise<Categoria> {
    if (!ehUuid(id)) throw new ItemNaoEncontradoError();
    const alteracao = validarAlteracaoCategoria(entrada);
    const resultado = await this.categorias.alterar(
      barbeariaId,
      id.toLowerCase(),
      alteracao,
      this.relogio.agora(),
    );
    switch (resultado.tipo) {
      case 'alterada':
        return resultado.categoria;
      case 'nao_encontrada':
        throw new ItemNaoEncontradoError();
      case 'servicos_ativos':
        throw new CategoriaComServicosAtivosError();
      case 'nome_duplicado':
        throw new NomeDuplicadoError();
    }
  }
}
