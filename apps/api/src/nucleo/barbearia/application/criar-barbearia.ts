import { gerarCodigoEntrada } from '../domain/codigo-entrada.js';
import { novaBarbearia, type DadosNovaBarbearia } from '../domain/barbearia.js';
import { CodigoEntradaDuplicadoError, GeracaoDeCodigoEsgotadaError } from './erros.js';
import { CadastroBarbearia } from './portas.js';

/** Colisão de um código aleatório de 31^8 combinações é raríssima: poucas retentativas bastam. */
export const MAXIMO_TENTATIVAS_CODIGO = 5;

export interface BarbeariaCriada {
  id: string;
  codigoEntrada: string;
}

export class CriarBarbearia {
  constructor(
    private readonly cadastro: CadastroBarbearia,
    private readonly gerarCodigo: () => string = gerarCodigoEntrada,
  ) {}

  /**
   * Valida tudo antes de tocar o banco. Código informado duplicado falha de imediato; código gerado
   * que colide é sorteado de novo, até `MAXIMO_TENTATIVAS_CODIGO` vezes.
   */
  async executar(dados: DadosNovaBarbearia): Promise<BarbeariaCriada> {
    if (dados.codigoEntrada !== undefined) {
      const barbearia = novaBarbearia(dados);
      const { id } = await this.cadastro.criar(barbearia);
      return { id, codigoEntrada: barbearia.codigoEntrada };
    }
    for (let tentativa = 1; tentativa <= MAXIMO_TENTATIVAS_CODIGO; tentativa += 1) {
      const barbearia = novaBarbearia({ ...dados, codigoEntrada: this.gerarCodigo() });
      try {
        const { id } = await this.cadastro.criar(barbearia);
        return { id, codigoEntrada: barbearia.codigoEntrada };
      } catch (erro) {
        if (!(erro instanceof CodigoEntradaDuplicadoError)) throw erro;
      }
    }
    throw new GeracaoDeCodigoEsgotadaError();
  }
}
