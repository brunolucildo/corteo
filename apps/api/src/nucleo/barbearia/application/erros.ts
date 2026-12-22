/** Inativa e inexistente são propositalmente indistinguíveis (R8). */
export class BarbeariaNaoEncontradaError extends Error {
  constructor() {
    super('barbearia_nao_encontrada');
    this.name = 'BarbeariaNaoEncontradaError';
  }
}

export class CodigoEntradaDuplicadoError extends Error {
  constructor() {
    super('codigo_entrada_duplicado: já existe uma barbearia com este código');
    this.name = 'CodigoEntradaDuplicadoError';
  }
}

export class GeracaoDeCodigoEsgotadaError extends Error {
  constructor() {
    super('geracao_de_codigo_esgotada: não foi possível gerar um código único; tente novamente');
    this.name = 'GeracaoDeCodigoEsgotadaError';
  }
}
