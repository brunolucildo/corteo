export {
  DadosCadastroInvalidosError,
  DadosRedefinicaoInvalidosError,
  EmailJaCadastradoError,
  TokenRedefinicaoInvalidoError,
  type ErroCampoDominio,
} from '../domain/erros.js';

/** Login recusado: mensagem e status únicos, sem dizer se o e-mail existe (R5). */
export class CredenciaisInvalidasError extends Error {
  constructor() {
    super('credenciais_invalidas');
    this.name = 'CredenciaisInvalidasError';
  }
}

/** Campos do login ausentes (estrutura), diferente de credencial errada. */
export class DadosLoginInvalidosError extends Error {
  constructor(readonly erros: ReadonlyArray<{ campo: string; mensagem: string }>) {
    super('dados_login_invalidos');
    this.name = 'DadosLoginInvalidosError';
  }
}

/** Refresh desconhecido, expirado, de sessão encerrada ou reutilizado: sempre o mesmo 401. */
export class RefreshInvalidoError extends Error {
  constructor() {
    super('refresh_invalido');
    this.name = 'RefreshInvalidoError';
  }
}

/** Sessão inexistente OU de outra conta: o mesmo 404 nos dois casos (não revela a existência). */
export class SessaoNaoEncontradaError extends Error {
  constructor() {
    super('sessao_nao_encontrada');
    this.name = 'SessaoNaoEncontradaError';
  }
}
