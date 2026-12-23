import type { Relogio } from '../../../shared/relogio.js';
import { validarCategoria, type Categoria } from '../domain/categoria.js';
import type { RepositorioCategoria } from '../domain/repositorios.js';
import { NomeDuplicadoError } from './erros.js';

export class CriarCategoria {
  constructor(
    private readonly categorias: RepositorioCategoria,
    private readonly relogio: Relogio,
  ) {}

  async executar(barbeariaId: string, entrada: { nome: unknown }): Promise<Categoria> {
    const dados = validarCategoria(entrada);
    const resultado = await this.categorias.criar(barbeariaId, dados, this.relogio.agora());
    if (resultado.tipo === 'nome_duplicado') throw new NomeDuplicadoError();
    return resultado.categoria;
  }
}
