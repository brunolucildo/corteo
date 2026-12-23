import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { AlteracaoServico } from '../domain/repositorios.js';
import {
  MENSAGEM_CATEGORIA_INVALIDA,
  validarAlteracaoServico,
  type EntradaAlteracaoServico,
  type Servico,
} from '../domain/servico.js';
import {
  CategoriaInativaError,
  DadosCatalogoInvalidosError,
  ItemNaoEncontradoError,
  NomeDuplicadoError,
} from './erros.js';

export class AlterarServico {
  constructor(
    private readonly servicos: AlteracaoServico,
    private readonly relogio: Relogio,
  ) {}

  async executar(
    barbeariaId: string,
    id: string,
    entrada: EntradaAlteracaoServico,
  ): Promise<Servico> {
    if (!ehUuid(id)) throw new ItemNaoEncontradoError();
    const alteracao = validarAlteracaoServico(entrada);
    const resultado = await this.servicos.alterar(
      barbeariaId,
      id.toLowerCase(),
      alteracao,
      this.relogio.agora(),
    );
    switch (resultado.tipo) {
      case 'alterado':
        return resultado.servico;
      case 'nao_encontrado':
        throw new ItemNaoEncontradoError();
      case 'categoria_inativa':
        throw new CategoriaInativaError();
      case 'nome_duplicado':
        throw new NomeDuplicadoError();
      case 'categoria_invalida':
        throw new DadosCatalogoInvalidosError([
          { campo: 'categoriaId', mensagem: MENSAGEM_CATEGORIA_INVALIDA },
        ]);
    }
  }
}
