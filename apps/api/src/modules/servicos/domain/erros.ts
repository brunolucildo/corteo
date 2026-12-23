export interface ErroCampoDominio {
  campo: string;
  mensagem: string;
}

/** Um ou mais campos inválidos no catálogo (todos os problemas de uma vez). */
export class DadosCatalogoInvalidosError extends Error {
  constructor(readonly erros: readonly ErroCampoDominio[]) {
    super('dados_catalogo_invalidos');
    this.name = 'DadosCatalogoInvalidosError';
  }
}
