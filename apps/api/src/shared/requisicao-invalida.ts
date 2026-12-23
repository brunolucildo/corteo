import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
  type HttpException,
} from '@nestjs/common';

export interface ErroCampo {
  campo: string;
  mensagem: string;
}

/** 400 com erros por campo; o `FiltroProblema` os devolve em `erros: [{campo, mensagem}]`. */
export class RequisicaoInvalidaException extends BadRequestException {
  constructor(readonly erros: readonly ErroCampo[]) {
    super('Dados inválidos.');
  }
}

/** 409 que aponta o campo em conflito (ex.: e-mail já cadastrado). */
export class ConflitoDeCampoException extends ConflictException {
  constructor(
    mensagem: string,
    readonly erros: readonly ErroCampo[],
  ) {
    super(mensagem);
  }
}

/** 422: a requisição é bem formada, mas viola uma regra de negócio (spec 0011). */
export class RegraVioladaException extends UnprocessableEntityException {
  constructor(
    mensagem: string,
    readonly erros: readonly ErroCampo[] = [],
  ) {
    super(mensagem);
  }
}

export function errosPorCampo(excecao: HttpException): ErroCampo[] | undefined {
  if (
    excecao instanceof RequisicaoInvalidaException ||
    excecao instanceof ConflitoDeCampoException ||
    (excecao instanceof RegraVioladaException && excecao.erros.length > 0)
  ) {
    return excecao.erros.map(({ campo, mensagem }) => ({ campo, mensagem }));
  }
  return undefined;
}
