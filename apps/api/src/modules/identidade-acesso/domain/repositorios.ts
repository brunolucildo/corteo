import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type { MudancaAcesso } from './acessos.js';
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

/** Item da lista de acessos: sem e-mail (só nome, papel, estado e data). */
export interface Acesso {
  id: string;
  nome: string;
  papel: Papel;
  ativo: boolean;
  criadoEm: Date;
}

export abstract class RepositorioVinculo {
  /**
   * Vínculo ATIVO da conta numa barbearia ATIVA, lido antes de haver barbearia na transação (política
   * de leitura por conta). Qualquer outra situação devolve `undefined`.
   */
  abstract buscarAtivo(
    contaId: string,
    barbeariaId: string,
  ): Promise<{ id: string; papel: Papel } | undefined>;

  /** Vínculos da barbearia (ativos e inativos), do mais antigo para o mais novo. */
  abstract listarDaBarbearia(
    barbeariaId: string,
    paginacao: Paginacao,
  ): Promise<{ itens: Acesso[]; total: number }>;
}

/** Vínculo ativo da própria conta, com o nome da barbearia. */
export interface VinculoProprio {
  barbeariaId: string;
  barbeariaNome: string;
  papel: Papel;
}

export abstract class LeituraVinculosProprios {
  /**
   * Vínculos ATIVOS da conta em barbearias ATIVAS, por nome da barbearia; sem barbearia na transação
   * (política de leitura por conta). `contaId` vem do token.
   */
  abstract listarAtivos(contaId: string): Promise<VinculoProprio[]>;
}

export interface NovoVinculoCliente {
  contaId: string;
  barbeariaId: string;
  criadoEm: Date;
}

export abstract class CadastroVinculoCliente {
  /**
   * Cria o vínculo de cliente ativo e a auditoria numa única transação. `undefined` quando a conta já
   * tem vínculo na barbearia (qualquer papel ou estado): nada é alterado.
   */
  abstract criar(novo: NovoVinculoCliente): Promise<{ id: string } | undefined>;
}

export interface PedidoAlteracaoAcesso {
  barbeariaId: string;
  /** Quem altera, como validado pela guarda. */
  ator: { vinculoId: string; contaId: string };
  alvoId: string;
  mudanca: MudancaAcesso;
  agora: Date;
}

export type ResultadoAlteracaoAcesso =
  | { tipo: 'ator_sem_permissao' }
  | { tipo: 'alvo_inexistente' }
  | { tipo: 'ultimo_administrador' }
  | { tipo: 'sem_mudanca'; acesso: Acesso }
  | { tipo: 'alterado'; acesso: Acesso; contaId: string; papelAnterior: Papel };

export abstract class AlteracaoAcesso {
  /**
   * Trava o alvo e os administradores ativos, decide por `decidirAlteracao` e grava a mudança com a
   * auditoria, tudo numa transação. Sem mudança real, nada é gravado.
   */
  abstract alterar(pedido: PedidoAlteracaoAcesso): Promise<ResultadoAlteracaoAcesso>;
}

/** Registro do grupo "acesso": só identificadores e papéis, nunca dado pessoal. */
export interface RegistroDeAcesso {
  id: string;
  acao: string;
  atorTipo: 'conta' | 'cli';
  atorContaId: string | null;
  alvoTipo: string;
  alvoId: string;
  detalhes: { papelAnterior?: string; papelNovo?: string } | null;
  ocorridaEm: Date;
}

export abstract class LeituraAuditoriaAcesso {
  /** Só o grupo "acesso" da barbearia, do registro mais novo para o mais antigo. */
  abstract listar(
    barbeariaId: string,
    paginacao: Paginacao,
  ): Promise<{ itens: RegistroDeAcesso[]; total: number }>;
}

export interface NovoAdministrador {
  emailNormalizado: string;
  codigoEntrada: string;
  criadoEm: Date;
}

export type ResultadoNovoAdministrador =
  | { tipo: 'criado'; barbeariaId: string }
  | { tipo: 'conta_inexistente' }
  | { tipo: 'barbearia_inexistente' }
  | { tipo: 'ja_vinculada' };

/** Escrita pelo papel ADMINISTRATIVO: usada apenas pela CLI, nunca pela API. */
export abstract class CadastroAdministrador {
  /** Cria o vínculo de administrador e a auditoria numa única transação. */
  abstract criar(novo: NovoAdministrador): Promise<ResultadoNovoAdministrador>;
}
