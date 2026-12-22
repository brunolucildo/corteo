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
