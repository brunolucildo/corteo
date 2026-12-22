/** Erros de domínio da barbearia: mensagens sem dados pessoais e sem eco de entrada arbitrária. */
export class CodigoEntradaInvalidoError extends Error {
  constructor() {
    super('codigo_entrada_invalido: use 8 caracteres entre 2-9 e A-Z, sem I, L e O');
    this.name = 'CodigoEntradaInvalidoError';
  }
}

export class FusoHorarioInvalidoError extends Error {
  constructor() {
    super('fuso_horario_invalido: informe um fuso IANA, por exemplo America/Sao_Paulo');
    this.name = 'FusoHorarioInvalidoError';
  }
}

export class NomeBarbeariaInvalidoError extends Error {
  constructor() {
    super('nome_barbearia_invalido: o nome não pode ser vazio');
    this.name = 'NomeBarbeariaInvalidoError';
  }
}
