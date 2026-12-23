import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Filtros } from '../../../shared/listagem.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type {
  AlteracaoDeProfissional,
  DadosProfissional,
  Profissional,
} from '../domain/profissional.js';

export const ORDENACOES_PROFISSIONAL = ['nomeExibicao', 'atualizadoEm'] as const;

/** Sem filtros informados: só os ativos, por nome. */
export type ConsultaProfissionais = Paginacao &
  Partial<Filtros<(typeof ORDENACOES_PROFISSIONAL)[number]>> & { servicoId?: string };

/** Registro de auditoria do grupo `profissionais`: só identificadores, nunca dado pessoal. */
export interface AuditoriaProfissional {
  acao:
    | 'profissional.ativado'
    | 'profissional.desativado'
    | 'profissional.conta_associada'
    | 'profissional.conta_removida';
  profissionalId: string;
  atorContaId: string;
  /** Só nas ações de conta: o identificador, nunca o e-mail. */
  contaId?: string;
  ocorridaEm: Date;
}

/**
 * Todo método roda na transação aberta pelo caso de uso (`comBarbearia`) e filtra pela barbearia do
 * vínculo validado pela guarda, além da RLS.
 */
export abstract class RepositorioProfissional {
  abstract inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    dados: DadosProfissional,
    agora: Date,
  ): Promise<Profissional>;
  abstract buscarPorId(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Profissional | undefined>;
  /** Trava a linha (`FOR NO KEY UPDATE`) até o fim da transação. */
  abstract travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Profissional | undefined>;
  /** A linha precisa ter sido travada antes, na mesma transação. */
  abstract atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    mudancas: AlteracaoDeProfissional,
    agora: Date,
  ): Promise<Profissional>;
  abstract auditar(
    tx: TransacaoBanco,
    barbeariaId: string,
    registro: AuditoriaProfissional,
  ): Promise<void>;
  /** Ids dos serviços executados, por profissional. */
  abstract servicoIdsDe(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: string[],
  ): Promise<Map<string, string[]>>;
  abstract adicionarServicos(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    servicoIds: string[],
    agora: Date,
  ): Promise<void>;
  abstract removerServicos(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    servicoIds: string[],
  ): Promise<void>;
  /** O estado vem da consulta; o padrão são os ativos, em ordem de dicionário por nome. */
  abstract listarAtivos(
    tx: TransacaoBanco,
    barbeariaId: string,
    consulta: ConsultaProfissionais,
  ): Promise<{ itens: Profissional[]; total: number }>;
}

/** Ligação do profissional com a conta. A linha do profissional precisa ter sido travada antes. */
export abstract class ContaDoProfissional {
  /** Lança `ContaJaAssociadaError` se a conta já é de outro profissional da barbearia. */
  abstract definir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    contaId: string | null,
    agora: Date,
  ): Promise<Profissional>;
}
