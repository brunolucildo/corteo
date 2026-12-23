/** Token de acesso: 15 minutos (R4). */
export const DURACAO_ACESSO_SEGUNDOS = 15 * 60;
/** Sessão e refresh: 30 dias, prazo ABSOLUTO desde o login (premissa do plano; a rotação não o estende). */
export const DURACAO_SESSAO_MS = 30 * 24 * 60 * 60 * 1000;

export interface Sessao {
  id: string;
  contaId: string;
  agente: string;
  criadaEm: Date;
  expiraEm: Date;
  encerradaEm: Date | null;
}

export interface RefreshRegistrado {
  hash: string;
  sessaoId: string;
  emitidoEm: Date;
  usadoEm: Date | null;
}

export interface NovaSessao {
  contaId: string;
  agente: string;
  criadaEm: Date;
  expiraEm: Date;
}

export function abrirSessao(contaId: string, agente: string, agora: Date): NovaSessao {
  return {
    contaId,
    agente,
    criadaEm: new Date(agora.getTime()),
    expiraEm: new Date(agora.getTime() + DURACAO_SESSAO_MS),
  };
}

export function sessaoAtiva(sessao: Sessao, agora: Date): boolean {
  return sessao.encerradaEm === null && sessao.expiraEm.getTime() > agora.getTime();
}

/**
 * Resultado de apresentar um refresh:
 * - `renovar`: refresh vigente e ainda não usado; gira (marca usado e emite o próximo);
 * - `reuso`: refresh já usado reapresentado numa sessão ativa; a sessão inteira deve ser encerrada;
 * - `recusar`: sessão já encerrada ou expirada; nenhum efeito.
 */
export type DecisaoRenovacao = 'renovar' | 'reuso' | 'recusar';

export function decidirRenovacao(
  sessao: Sessao,
  refresh: RefreshRegistrado,
  agora: Date,
): DecisaoRenovacao {
  if (!sessaoAtiva(sessao, agora)) return 'recusar';
  return refresh.usadoEm === null ? 'renovar' : 'reuso';
}
