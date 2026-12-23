import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAGEM_SEM_ACESSO } from '../../../shared/autenticacao/index.js';
import {
  LimiteExcedidoError,
  LimiteExcedidoException,
} from '../../../shared/limite-requisicoes.js';
import {
  ConflitoDeCampoException,
  RequisicaoInvalidaException,
} from '../../../shared/requisicao-invalida.js';
import {
  AtorSemPermissaoError,
  ConflitoDeContaError,
  ContaJaAssociadaError,
  DadosProfissionalInvalidosError,
  EmailDeContaError,
  FiltroRestritoError,
  ProfissionalNaoEncontradoError,
  type MotivoConflitoDeConta,
} from '../application/erros.js';

const MENSAGENS_EMAIL = {
  email_invalido: 'Informe um e-mail válido.',
  nao_encontrada: 'Não há conta com este e-mail. Peça à pessoa para se cadastrar antes.',
};
const MENSAGENS_CONFLITO: Record<MotivoConflitoDeConta | 'conta_em_outro', string> = {
  profissional_com_outra_conta:
    'Este profissional já tem outra conta associada. Remova a associação antes.',
  conta_em_outro: 'Esta conta já está associada a outro profissional.',
  papel_incompativel:
    'Esta conta é de cliente ou administrador nesta barbearia. Mude o papel em Acessos antes.',
  ja_vinculada: 'Esta conta acabou de receber um vínculo nesta barbearia. Tente novamente.',
};

const conflitoDeEmail = (mensagem: string): ConflitoDeCampoException =>
  new ConflitoDeCampoException(mensagem, [{ campo: 'email', mensagem }]);

/** Converte os erros dos casos de uso em respostas HTTP; o que não é conhecido sobe como veio. */
export async function traduzirErros<T>(executar: () => Promise<T>): Promise<T> {
  try {
    return await executar();
  } catch (erro) {
    if (erro instanceof DadosProfissionalInvalidosError) {
      throw new RequisicaoInvalidaException(erro.erros);
    }
    if (erro instanceof ProfissionalNaoEncontradoError) {
      throw new NotFoundException('Profissional não encontrado.');
    }
    if (erro instanceof EmailDeContaError) {
      throw new RequisicaoInvalidaException([
        { campo: 'email', mensagem: MENSAGENS_EMAIL[erro.motivo] },
      ]);
    }
    if (erro instanceof ConflitoDeContaError) {
      throw conflitoDeEmail(MENSAGENS_CONFLITO[erro.motivo]);
    }
    if (erro instanceof ContaJaAssociadaError) {
      throw conflitoDeEmail(MENSAGENS_CONFLITO.conta_em_outro);
    }
    if (erro instanceof AtorSemPermissaoError || erro instanceof FiltroRestritoError) {
      throw new ForbiddenException(MENSAGEM_SEM_ACESSO);
    }
    if (erro instanceof LimiteExcedidoError) {
      throw new LimiteExcedidoException(erro.retentarEmSegundos);
    }
    throw erro;
  }
}
