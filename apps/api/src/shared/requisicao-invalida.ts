import { BadRequestException, ConflictException, type HttpException } from '@nestjs/common';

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

export function errosPorCampo(excecao: HttpException): ErroCampo[] | undefined {
  if (
    excecao instanceof RequisicaoInvalidaException ||
    excecao instanceof ConflitoDeCampoException
  ) {
    return excecao.erros.map(({ campo, mensagem }) => ({ campo, mensagem }));
  }
  return undefined;
}
