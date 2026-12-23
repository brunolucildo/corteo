export interface ErroCampoDominio {
  campo: string;
  mensagem: string;
}

/** Um ou mais campos inválidos do cliente. As mensagens nunca repetem o valor enviado. */
export class DadosClienteInvalidosError extends Error {
  constructor(readonly erros: readonly ErroCampoDominio[]) {
    super('dados_cliente_invalidos');
    this.name = 'DadosClienteInvalidosError';
  }
}

/** O CPF já é de outro cliente da barbearia, ativo ou inativo. */
export class CpfRepetidoError extends Error {
  constructor() {
    super('cpf_repetido');
    this.name = 'CpfRepetidoError';
  }
}
