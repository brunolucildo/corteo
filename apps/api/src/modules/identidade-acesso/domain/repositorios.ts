import type { NovoConsentimento } from './consentimento.js';
import type { NovaRedefinicao } from './redefinicao-senha.js';
import type { NovaSessao, Sessao } from './sessao.js';

export interface ContaPersistida {
  id: string;
  nome: string;
  email: string;
  senhaHash: string;
  criadaEm: Date;
}

export interface NovaConta {
  nome: string;
  email: string;
  senhaHash: string;
  criadaEm: Date;
}

export abstract class RepositorioConta {
  /**
   * Grava a conta e os aceites numa única transação. E-mail repetido lança `EmailJaCadastradoError`
   * (capturado FORA do executor transacional: a transação já foi desfeita).
   */
  abstract criarComConsentimentos(
    conta: NovaConta,
    consentimentos: readonly NovoConsentimento[],
  ): Promise<{ id: string }>;

  abstract buscarPorEmail(emailNormalizado: string): Promise<ContaPersistida | undefined>;

  abstract buscarPorId(id: string): Promise<ContaPersistida | undefined>;
}

/** Resultado da rotação do refresh. O repositório NÃO lança em reuso: o efeito precisa persistir. */
export type ResultadoRotacao =
  | { tipo: 'renovado'; contaId: string; sessaoId: string; expiraEm: Date }
  | { tipo: 'reuso' }
  | { tipo: 'recusado' };

export abstract class RepositorioSessao {
  /**
   * Cria a sessão e o primeiro refresh (hash) numa transação; devolve o id da sessão. Trava a conta
   * (`FOR SHARE`) e só insere se `senha_hash` ainda for o `senhaHashVerificado` (o que o login conferiu);
   * senão lança `SenhaAlteradaError` (corrida com a redefinição, spec 0004).
   */
  abstract abrir(
    sessao: NovaSessao,
    refreshHash: string,
    agora: Date,
    senhaHashVerificado: string,
  ): Promise<{ id: string }>;

  /** Leitura por PK, sempre com `conta_id` (sessão de outra conta não aparece). */
  abstract buscarPorId(sessaoId: string, contaId: string): Promise<Sessao | undefined>;

  /**
   * Gira o refresh sob `SELECT ... FOR UPDATE` da sessão. Hash desconhecido → `recusado` sem efeito.
   * Reuso → encerra a sessão, confirma (COMMIT) e RETORNA `reuso`.
   */
  abstract rotacionar(
    hashApresentado: string,
    novoHash: string,
    agora: Date,
  ): Promise<ResultadoRotacao>;

  /** Sessões ATIVAS (não encerradas e não expiradas) da conta, da mais recente para a mais antiga. */
  abstract listarAtivas(contaId: string, agora: Date): Promise<Sessao[]>;

  /**
   * Encerra uma sessão DA CONTA (filtra por `conta_id`). `inexistente` quando o id não existe ou é de
   * outra conta (a apresentação responde 404 nos dois casos). Já encerrada: idempotente (`encerrada`).
   */
  abstract encerrar(
    sessaoId: string,
    contaId: string,
    agora: Date,
  ): Promise<'encerrada' | 'inexistente'>;

  /**
   * Encerra a sessão a que o refresh pertence (qualquer geração dela). Hash desconhecido ou sessão já
   * encerrada: nenhum efeito e nenhum erro (idempotente).
   */
  abstract encerrarPorRefresh(hashApresentado: string, agora: Date): Promise<void>;
}

/** Resultado da confirmação. O repositório NÃO lança em token recusado: o erro HTTP sai após o COMMIT. */
export type ResultadoRedefinicao =
  { tipo: 'redefinida'; contaId: string; email: string } | { tipo: 'recusada' };

export abstract class RepositorioRedefinicaoSenha {
  /**
   * Trava a conta, invalida TODOS os tokens anteriores ainda ativos e grava o novo (R4), numa
   * transação: nunca há dois tokens válidos para a mesma conta.
   */
  abstract emitir(nova: NovaRedefinicao, agora: Date): Promise<void>;

  /** Leitura barata (sem trava): o token existe, não foi usado, nem invalidado, nem expirou? */
  abstract tokenUtilizavel(tokenHash: string, agora: Date): Promise<boolean>;

  /**
   * Confirmação ATÔMICA numa única transação: trava a conta, consome o token (condicional: não usado,
   * não invalidado, não expirado), grava a nova senha e encerra TODAS as sessões ativas da conta.
   * Token recusado volta como `recusada`, sem nenhum efeito.
   */
  abstract redefinir(
    tokenHash: string,
    novaSenhaHash: string,
    agora: Date,
  ): Promise<ResultadoRedefinicao>;
}
