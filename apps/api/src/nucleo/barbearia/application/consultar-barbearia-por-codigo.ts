import { CodigoEntradaInvalidoError } from '../domain/erros.js';
import { normalizarCodigoEntrada } from '../domain/codigo-entrada.js';
import { BarbeariaNaoEncontradaError } from './erros.js';
import { LeituraBarbearia, type BarbeariaPorCodigo } from './portas.js';

export class ConsultarBarbeariaPorCodigo {
  constructor(private readonly leitura: LeituraBarbearia) {}

  /** Código malformado, inexistente ou de barbearia inativa: todos viram "não encontrada". */
  async executar(codigoEntrada: string): Promise<BarbeariaPorCodigo> {
    let codigo: string;
    try {
      codigo = normalizarCodigoEntrada(codigoEntrada);
    } catch (erro) {
      if (erro instanceof CodigoEntradaInvalidoError) throw new BarbeariaNaoEncontradaError();
      throw erro;
    }
    const barbearia = await this.leitura.buscarAtivaPorCodigo(codigo);
    if (!barbearia) throw new BarbeariaNaoEncontradaError();
    return barbearia;
  }
}
