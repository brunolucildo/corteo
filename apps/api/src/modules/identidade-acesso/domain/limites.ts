import type { RegraLimite } from '../../../shared/limite-requisicoes.js';

const QUINZE_MINUTOS_MS = 15 * 60 * 1000;

/** R8: 5 falhas em 15 min por e-mail + origem; bloqueio de 15 min (premissa: "conta e origem" = par e-mail+IP). */
export const REGRA_LIMITE_LOGIN: RegraLimite = {
  escopo: 'login',
  maximo: 5,
  janelaMs: QUINZE_MINUTOS_MS,
  bloqueioMs: QUINZE_MINUTOS_MS,
};

/** Cadastro: 5 respostas 409 (e-mail já cadastrado) por origem em 15 min; bloqueio de 15 min. */
export const REGRA_LIMITE_CADASTRO: RegraLimite = {
  escopo: 'cadastro',
  maximo: 5,
  janelaMs: QUINZE_MINUTOS_MS,
  bloqueioMs: QUINZE_MINUTOS_MS,
};

/** Entrada por código (spec 0005): 5 tentativas sem vínculo criado em 15 min por CONTA; bloqueio de 15 min. */
export const REGRA_LIMITE_ENTRADA_CODIGO: RegraLimite = {
  escopo: 'entrada_codigo',
  maximo: 5,
  janelaMs: QUINZE_MINUTOS_MS,
  bloqueioMs: QUINZE_MINUTOS_MS,
};

/**
 * Busca de conta por e-mail pelo administrador (spec 0007): 10 tentativas em 15 min por conta do ator;
 * bloqueio de 15 min. Sucesso também conta e o contador nunca é zerado.
 */
export const REGRA_LIMITE_BUSCA_CONTA: RegraLimite = {
  escopo: 'busca_conta_email',
  maximo: 10,
  janelaMs: QUINZE_MINUTOS_MS,
  bloqueioMs: QUINZE_MINUTOS_MS,
};

/** Origem não identificada compartilha um único balde (fecha para o lado seguro). */
export const ORIGEM_DESCONHECIDA = 'desconhecida';

/**
 * Partes da chave do login: e-mail normalizado (ou o texto aparado em minúsculas se malformado, para
 * que e-mail inválido também seja limitado) e a origem.
 */
export function partesLimiteLogin(
  emailNormalizado: string | undefined,
  bruto: string,
  origem: string,
): string[] {
  const email = emailNormalizado ?? bruto.trim().toLowerCase().slice(0, 254);
  return [email, origem || ORIGEM_DESCONHECIDA];
}

export function partesLimiteCadastro(origem: string): string[] {
  return [origem || ORIGEM_DESCONHECIDA];
}

const UMA_HORA_MS = 60 * 60 * 1000;

/** Spec 0004, R5: 3 pedidos de redefinição por hora por CONTA (e-mail normalizado, sem IP); bloqueio de 1 h. */
export const REGRA_LIMITE_REDEFINICAO_CONTA: RegraLimite = {
  escopo: 'redefinicao_conta',
  maximo: 3,
  janelaMs: UMA_HORA_MS,
  bloqueioMs: UMA_HORA_MS,
};

/** Spec 0004, R5: 10 pedidos por hora por ORIGEM (premissa não confirmada, reversível); bloqueio de 1 h. */
export const REGRA_LIMITE_REDEFINICAO_ORIGEM: RegraLimite = {
  escopo: 'redefinicao_origem',
  maximo: 10,
  janelaMs: UMA_HORA_MS,
  bloqueioMs: UMA_HORA_MS,
};

export function partesLimiteRedefinicaoConta(emailNormalizado: string): string[] {
  return [emailNormalizado];
}

export function partesLimiteRedefinicaoOrigem(origem: string): string[] {
  return [origem || ORIGEM_DESCONHECIDA];
}
