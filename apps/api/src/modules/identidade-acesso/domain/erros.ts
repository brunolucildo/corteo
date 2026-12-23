export interface ErroCampoDominio {
  campo: string;
  mensagem: string;
}

/** Cadastro recusado: um ou mais campos inválidos (todos os problemas de uma vez). */
export class DadosCadastroInvalidosError extends Error {
  constructor(readonly erros: readonly ErroCampoDominio[]) {
    super('dados_cadastro_invalidos');
    this.name = 'DadosCadastroInvalidosError';
  }
}

export class EmailJaCadastradoError extends Error {
  constructor() {
    super('email_ja_cadastrado');
    this.name = 'EmailJaCadastradoError';
  }
}

/** Redefinição recusada por campo inválido (e-mail do pedido ou nova senha fora da política). */
export class DadosRedefinicaoInvalidosError extends Error {
  constructor(readonly erros: readonly ErroCampoDominio[]) {
    super('dados_redefinicao_invalidos');
    this.name = 'DadosRedefinicaoInvalidosError';
  }
}

/** Token de redefinição malformado, desconhecido, expirado, usado ou invalidado: sempre o mesmo erro. */
export class TokenRedefinicaoInvalidoError extends Error {
  constructor() {
    super('token_redefinicao_invalido');
    this.name = 'TokenRedefinicaoInvalidoError';
  }
}

/** A senha da conta mudou entre a verificação do login e a abertura da sessão (corrida com a redefinição). */
export class SenhaAlteradaError extends Error {
  constructor() {
    super('senha_alterada');
    this.name = 'SenhaAlteradaError';
  }
}
