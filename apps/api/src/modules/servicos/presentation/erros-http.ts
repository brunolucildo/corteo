import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAGEM_SEM_ACESSO } from '../../../shared/autenticacao/index.js';
import {
  ConflitoDeCampoException,
  RegraVioladaException,
  RequisicaoInvalidaException,
} from '../../../shared/requisicao-invalida.js';
import {
  CategoriaComServicosAtivosError,
  CategoriaInativaError,
  DadosCatalogoInvalidosError,
  FiltroRestritoError,
  IntervaloDeInicioInvalidoError,
  ItemNaoEncontradoError,
  NomeDuplicadoError,
} from '../application/erros.js';

export const MENSAGEM_CATEGORIA_COM_SERVICOS_ATIVOS =
  'Há serviços ativos nesta categoria. Desative-os ou mude-os de categoria antes.';
export const MENSAGEM_CATEGORIA_INATIVA =
  'A categoria deste serviço está inativa. Reative-a ou escolha outra.';

const conflito = (campo: string, mensagem: string): ConflitoDeCampoException =>
  new ConflitoDeCampoException(mensagem, [{ campo, mensagem }]);

/** Converte os erros dos casos de uso em respostas HTTP; o que não é conhecido sobe como veio. */
export async function traduzirErros<T>(
  mensagens: { naoEncontrado: string; nomeDuplicado: string },
  executar: () => Promise<T>,
): Promise<T> {
  try {
    return await executar();
  } catch (erro) {
    // Antes do 400: é uma especialização dele.
    if (erro instanceof IntervaloDeInicioInvalidoError) {
      throw new RegraVioladaException('O intervalo de início é inválido.', erro.erros);
    }
    if (erro instanceof DadosCatalogoInvalidosError) {
      throw new RequisicaoInvalidaException(erro.erros);
    }
    if (erro instanceof FiltroRestritoError) throw new ForbiddenException(MENSAGEM_SEM_ACESSO);
    if (erro instanceof ItemNaoEncontradoError) {
      throw new NotFoundException(mensagens.naoEncontrado);
    }
    if (erro instanceof NomeDuplicadoError) {
      throw conflito('nome', mensagens.nomeDuplicado);
    }
    if (erro instanceof CategoriaComServicosAtivosError) {
      throw conflito('ativa', MENSAGEM_CATEGORIA_COM_SERVICOS_ATIVOS);
    }
    if (erro instanceof CategoriaInativaError) {
      throw conflito('categoriaId', MENSAGEM_CATEGORIA_INATIVA);
    }
    throw erro;
  }
}
