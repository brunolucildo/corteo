import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
export abstract class HashSenha {
  /** PHC `$argon2id$...` com sal aleatório. */
  abstract gerar(senha: string): Promise<string>;
  /** Compara em tempo constante; hash malformado dá `false`. */
  abstract verificar(senha: string, hash: string): Promise<boolean>;
  /** Hash fictício, com os mesmos parâmetros, para igualar o custo quando a conta não existe (R5). */
  abstract hashFicticio(): Promise<string>;
}

export interface DadosToken {
  contaId: string;
  sessaoId: string;
}

export abstract class TokenAcesso {
  /** JWT HS256 de 15 minutos; `iat`/`exp` vêm do relógio injetado. */
  abstract emitir(dados: DadosToken, agora: Date): Promise<{ token: string; expiraEm: Date }>;
  /** `undefined` para qualquer falha (assinatura, emissor, público, prazo, claims). */
  abstract validar(
    token: string,
    agora: Date,
  ): Promise<(DadosToken & { expiraEm: Date }) | undefined>;
}

export interface RefreshGerado {
  /** Valor opaco entregue ao cliente; nunca persistido. */
  token: string;
  /** SHA-256 (hex) do token; é o que se guarda. */
  hash: string;
}

export abstract class GeradorRefresh {
  abstract gerar(): RefreshGerado;
  abstract hashDe(token: string): string;
  /** Formato esperado do token (descarta lixo antes de ir ao banco). */
  abstract formatoValido(token: string): boolean;
}

export interface MensagemEmail {
  /** Destinatário: dado pessoal; nenhum adaptador o registra em log. */
  para: string;
  assunto: string;
  corpo: string;
}

/**
 * Envio de e-mail (ADR 0024, proposto): o domínio não conhece o provedor. Adaptadores: captura em
 * arquivo (dev e testes; nada é enviado) e Resend (produção). Rejeita em caso de falha; quem chama
 * decide (a solicitação de redefinição registra só o tipo do erro e responde igual).
 */
export abstract class EnviadorEmail {
  abstract enviar(mensagem: MensagemEmail): Promise<void>;
}

export interface TokenRedefinicaoGerado {
  /** Valor opaco enviado por e-mail; nunca persistido nem logado. */
  token: string;
  /** SHA-256 (hex) do token; é o que se guarda. */
  hash: string;
}

export abstract class GeradorTokenRedefinicao {
  abstract gerar(): TokenRedefinicaoGerado;
  abstract hashDe(token: string): string;
  /** Formato esperado do token (descarta lixo antes de ir ao banco). */
  abstract formatoValido(token: string): boolean;
}

export interface VinculoTravado {
  id: string;
  contaId: string;
  papel: Papel;
  ativo: boolean;
}

export interface NovoVinculoBarbeiro {
  contaId: string;
  barbeariaId: string;
  /** Administrador que pediu a criação (vai para a auditoria). */
  atorContaId: string;
  criadoEm: Date;
}

export interface MudancaEstadoVinculo {
  vinculoId: string;
  barbeariaId: string;
  ativo: boolean;
  atorContaId: string;
  agora: Date;
}

/** Escritas do vínculo de barbeiro, sempre na transação (`comBarbearia`) de quem chama. */
export abstract class VinculoDoBarbeiro {
  /** Vínculos das contas na barbearia, travados (`FOR NO KEY UPDATE`) em ordem de id. */
  abstract travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaIds: readonly string[],
  ): Promise<VinculoTravado[]>;
  /** Cria o vínculo ativo e a auditoria; `undefined` se a conta já tem vínculo na barbearia. */
  abstract criar(
    tx: TransacaoBanco,
    novo: NovoVinculoBarbeiro,
  ): Promise<{ id: string } | undefined>;
  /** Ativa ou desativa e audita; o vínculo precisa ter sido travado antes. */
  abstract definirAtivo(tx: TransacaoBanco, mudanca: MudancaEstadoVinculo): Promise<void>;
}

/** Leitura do nome de uma conta vinculada à barbearia (spec 0009). */
export abstract class LeituraNomeDaConta {
  abstract ler(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
  ): Promise<string | undefined>;
}
