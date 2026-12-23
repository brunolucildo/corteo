export {
  DadosProfissionalInvalidosError,
  FolgaRepetidaError,
  type ErroCampoDominio,
} from '../domain/erros.js';

/** Inexistente, de outra barbearia, id malformado ou inativo para quem não é administrador. */
export class ProfissionalNaoEncontradoError extends Error {
  constructor() {
    super('profissional_nao_encontrado');
    this.name = 'ProfissionalNaoEncontradoError';
  }
}

/** Só o administrador vê inativos. */
export class FiltroRestritoError extends Error {
  constructor() {
    super('filtro_restrito');
    this.name = 'FiltroRestritoError';
  }
}

/** A conta já está em outro profissional da mesma barbearia. */
export class ContaJaAssociadaError extends Error {
  constructor() {
    super('conta_ja_associada');
    this.name = 'ContaJaAssociadaError';
  }
}

export type MotivoConflitoDeConta =
  'profissional_com_outra_conta' | 'papel_incompativel' | 'ja_vinculada';

export class ConflitoDeContaError extends Error {
  constructor(readonly motivo: MotivoConflitoDeConta) {
    super(motivo);
    this.name = 'ConflitoDeContaError';
  }
}

export class EmailDeContaError extends Error {
  constructor(readonly motivo: 'email_invalido' | 'nao_encontrada') {
    super(motivo);
    this.name = 'EmailDeContaError';
  }
}

/** O ator deixou de ser administrador ativo entre a guarda e a transação. */
export class AtorSemPermissaoError extends Error {
  constructor() {
    super('ator_sem_permissao');
    this.name = 'AtorSemPermissaoError';
  }
}
