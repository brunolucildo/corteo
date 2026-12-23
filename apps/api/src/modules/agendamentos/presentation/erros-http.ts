import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAGEM_SEM_ACESSO } from '../../../shared/autenticacao/index.js';
import {
  RegraVioladaException,
  RequisicaoInvalidaException,
} from '../../../shared/requisicao-invalida.js';
import {
  AgendamentoNaoEncontradoError,
  ConflitoDeHorarioError,
  AgendamentoNaoPermitidoError,
  DadosAgendamentoInvalidosError,
  RegraVioladaError,
} from '../application/erros.js';

/** Sem nenhum dado do outro agendamento. */
const MENSAGEM_CONFLITO = 'Este horário não está mais disponível.';

/** Converte os erros dos casos de uso em respostas HTTP; o que não é conhecido sobe como veio. */
export async function traduzirErros<T>(executar: () => Promise<T>): Promise<T> {
  try {
    return await executar();
  } catch (erro) {
    if (erro instanceof DadosAgendamentoInvalidosError) {
      throw new RequisicaoInvalidaException(erro.erros);
    }
    if (erro instanceof RegraVioladaError) {
      throw new RegraVioladaException(erro.message, erro.erros);
    }
    if (erro instanceof AgendamentoNaoEncontradoError) {
      throw new NotFoundException('Agendamento não encontrado.');
    }
    if (erro instanceof ConflitoDeHorarioError) throw new ConflictException(MENSAGEM_CONFLITO);
    if (erro instanceof AgendamentoNaoPermitidoError) {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO);
    }
    throw erro;
  }
}
