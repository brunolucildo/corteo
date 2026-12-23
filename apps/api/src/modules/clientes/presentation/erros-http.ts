import { NotFoundException } from '@nestjs/common';
import {
  ConflitoDeCampoException,
  RequisicaoInvalidaException,
} from '../../../shared/requisicao-invalida.js';
import {
  ClienteNaoEncontradoError,
  CpfRepetidoError,
  DadosClienteInvalidosError,
} from '../application/erros.js';

/** Sem nome nem identificador do outro cliente. */
const MENSAGEM_CPF_REPETIDO =
  'Já existe um cliente com este CPF nesta barbearia, ativo ou inativo.';

/** Converte os erros dos casos de uso em respostas HTTP; o que não é conhecido sobe como veio. */
export async function traduzirErros<T>(executar: () => Promise<T>): Promise<T> {
  try {
    return await executar();
  } catch (erro) {
    if (erro instanceof DadosClienteInvalidosError) {
      throw new RequisicaoInvalidaException(erro.erros);
    }
    if (erro instanceof ClienteNaoEncontradoError) {
      throw new NotFoundException('Cliente não encontrado.');
    }
    if (erro instanceof CpfRepetidoError) {
      throw new ConflitoDeCampoException(MENSAGEM_CPF_REPETIDO, [
        { campo: 'cpf', mensagem: MENSAGEM_CPF_REPETIDO },
      ]);
    }
    throw erro;
  }
}
