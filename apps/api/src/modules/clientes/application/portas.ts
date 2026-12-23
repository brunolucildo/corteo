import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Filtros } from '../../../shared/listagem.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type { AlteracaoDeCliente, Cliente, DadosCliente } from '../domain/cliente.js';

export const ORDENACOES_CLIENTE = ['nome', 'atualizadoEm'] as const;

/** Sem filtros informados: só os ativos, por nome. */
export type ConsultaClientes = Paginacao & Partial<Filtros<(typeof ORDENACOES_CLIENTE)[number]>>;

export interface NovoClienteDeConta {
  contaId: string;
  nome: string;
}

/** Registro de auditoria do grupo `clientes`: identificadores e NOMES de campos, nunca valores. */
export interface AuditoriaCliente {
  acao: 'cliente.criado' | 'cliente.alterado' | 'cliente.ativado' | 'cliente.desativado';
  clienteId: string;
  atorContaId: string;
  campos?: string[];
  ocorridaEm: Date;
}

/**
 * Todo método roda na transação aberta pelo caso de uso (`comBarbearia`) e filtra pela barbearia do
 * vínculo validado pela guarda, além da RLS.
 */
export abstract class RepositorioCliente {
  /** Lança `CpfRepetidoError`; a transação fica abortada. */
  abstract inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    dados: DadosCliente,
    agora: Date,
  ): Promise<Cliente>;
  /** Cadastro ativo ligado à conta; `undefined` se a conta já tem cadastro na barbearia. */
  abstract inserirDaConta(
    tx: TransacaoBanco,
    barbeariaId: string,
    novo: NovoClienteDeConta,
    agora: Date,
  ): Promise<{ id: string } | undefined>;
  abstract buscarPorId(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Cliente | undefined>;
  /** Trava a linha (`FOR NO KEY UPDATE`) até o fim da transação. */
  abstract travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Cliente | undefined>;
  /** A linha precisa ter sido travada antes. Lança `CpfRepetidoError`. */
  abstract atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    mudancas: AlteracaoDeCliente,
    agora: Date,
  ): Promise<Cliente>;
  abstract listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    consulta: ConsultaClientes,
  ): Promise<{ itens: Cliente[]; total: number }>;
  abstract auditar(
    tx: TransacaoBanco,
    barbeariaId: string,
    registro: AuditoriaCliente,
  ): Promise<void>;
}
