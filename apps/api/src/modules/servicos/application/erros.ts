export {
  DadosCatalogoInvalidosError,
  IntervaloDeInicioInvalidoError,
  type ErroCampoDominio,
} from '../domain/erros.js';

/** Inexistente, de outra barbearia, id malformado ou inativo para quem não é administrador. */
export class ItemNaoEncontradoError extends Error {
  constructor() {
    super('item_nao_encontrado');
    this.name = 'ItemNaoEncontradoError';
  }
}

export class NomeDuplicadoError extends Error {
  constructor() {
    super('nome_duplicado');
    this.name = 'NomeDuplicadoError';
  }
}

export class CategoriaComServicosAtivosError extends Error {
  constructor() {
    super('categoria_com_servicos_ativos');
    this.name = 'CategoriaComServicosAtivosError';
  }
}

/** Reativar serviço cuja categoria está inativa. */
export class CategoriaInativaError extends Error {
  constructor() {
    super('categoria_inativa');
    this.name = 'CategoriaInativaError';
  }
}

/** Só o administrador vê inativos. */
export class FiltroRestritoError extends Error {
  constructor() {
    super('filtro_restrito');
    this.name = 'FiltroRestritoError';
  }
}
