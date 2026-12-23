export interface ErroCampoDominio {
  campo: string;
  mensagem: string;
}

/** Um ou mais campos inválidos do profissional (todos os problemas de uma vez). */
export class DadosProfissionalInvalidosError extends Error {
  constructor(readonly erros: readonly ErroCampoDominio[]) {
    super('dados_profissional_invalidos');
    this.name = 'DadosProfissionalInvalidosError';
  }
}

/** Já existe folga deste profissional na data. */
export class FolgaRepetidaError extends Error {
  constructor() {
    super('folga_repetida');
    this.name = 'FolgaRepetidaError';
  }
}
