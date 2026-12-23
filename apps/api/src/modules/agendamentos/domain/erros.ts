/** Nenhum destes erros carrega texto livre (observações) nem dado de outro agendamento. */
export interface ErroDeCampo {
  campo: string;
  mensagem: string;
}

/** Entrada malformada: campo ausente, tipo, formato (400). */
export class DadosAgendamentoInvalidosError extends Error {
  constructor(readonly erros: readonly ErroDeCampo[]) {
    super('dados_de_agendamento_invalidos');
    this.name = 'DadosAgendamentoInvalidosError';
  }
}

/** Regra de negócio violada (422). `message` é o texto público. */
export class RegraVioladaError extends Error {
  constructor(
    mensagem: string,
    readonly erros: readonly ErroDeCampo[] = [],
  ) {
    super(mensagem);
    this.name = 'RegraVioladaError';
  }
}

/**
 * A recusa é daquele profissional (desativado, folga nova, deixou de executar): em "qualquer
 * profissional", tenta-se o próximo (spec 0012).
 */
export class ProfissionalIndisponivelError extends RegraVioladaError {}

/** A restrição de exclusão recusou o intervalo (409). Sem `cause`: o erro do banco traz o texto. */
export class ConflitoDeHorarioError extends Error {
  constructor() {
    super('conflito_de_horario');
    this.name = 'ConflitoDeHorarioError';
  }
}

/** O papel não pode, ou o cliente tentou agir sobre o que é de outro (403). */
export class AgendamentoNaoPermitidoError extends Error {
  constructor() {
    super('agendamento_nao_permitido');
    this.name = 'AgendamentoNaoPermitidoError';
  }
}

/** Inexistente, de outra barbearia ou fora do que o papel pode consultar (404). */
export class AgendamentoNaoEncontradoError extends Error {
  constructor() {
    super('agendamento_nao_encontrado');
    this.name = 'AgendamentoNaoEncontradoError';
  }
}
