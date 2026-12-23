export { CpfRepetidoError, DadosClienteInvalidosError } from '../domain/erros.js';

/** Inexistente, de outra barbearia ou id malformado. */
export class ClienteNaoEncontradoError extends Error {
  constructor() {
    super('cliente_nao_encontrado');
    this.name = 'ClienteNaoEncontradoError';
  }
}
