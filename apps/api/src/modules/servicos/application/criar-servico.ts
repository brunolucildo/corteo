import type { Relogio } from '../../../shared/relogio.js';
import type { RepositorioServico } from '../domain/repositorios.js';
import {
  MENSAGEM_CATEGORIA_INVALIDA,
  validarServico,
  type EntradaServico,
  type Servico,
} from '../domain/servico.js';
import { DadosCatalogoInvalidosError, NomeDuplicadoError } from './erros.js';

export class CriarServico {
  constructor(
    private readonly servicos: RepositorioServico,
    private readonly relogio: Relogio,
  ) {}

  async executar(barbeariaId: string, entrada: EntradaServico): Promise<Servico> {
    const dados = validarServico(entrada);
    const resultado = await this.servicos.criar(barbeariaId, dados, this.relogio.agora());
    switch (resultado.tipo) {
      case 'criado':
        return resultado.servico;
      case 'nome_duplicado':
        throw new NomeDuplicadoError();
      case 'categoria_invalida':
        throw new DadosCatalogoInvalidosError([
          { campo: 'categoriaId', mensagem: MENSAGEM_CATEGORIA_INVALIDA },
        ]);
    }
  }
}
