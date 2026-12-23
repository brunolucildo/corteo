import type { Filtros } from '../../../shared/listagem.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type { AlteracaoDeCategoria, Categoria, DadosCategoria } from './categoria.js';
import type { AlteracaoDeServico, DadosServico, Servico } from './servico.js';

export interface Pagina<T> {
  itens: T[];
  total: number;
}

export type ResultadoCriacaoCategoria =
  { tipo: 'criada'; categoria: Categoria } | { tipo: 'nome_duplicado' };

export type ResultadoAlteracaoCategoria =
  | { tipo: 'alterada'; categoria: Categoria }
  | { tipo: 'nao_encontrada' }
  | { tipo: 'servicos_ativos' }
  | { tipo: 'nome_duplicado' };

export type ResultadoAlteracaoServico =
  | { tipo: 'alterado'; servico: Servico }
  | { tipo: 'nao_encontrado' }
  | { tipo: 'nome_duplicado' }
  | { tipo: 'categoria_invalida' }
  | { tipo: 'categoria_inativa' };

export type ResultadoCriacaoServico =
  | { tipo: 'criado'; servico: Servico }
  | { tipo: 'nome_duplicado' }
  | { tipo: 'categoria_invalida' };

export const ORDENACOES_CATEGORIA = ['nome', 'atualizadoEm'] as const;
export const ORDENACOES_SERVICO = [
  'nome',
  'precoCentavos',
  'duracaoMinutos',
  'atualizadoEm',
] as const;

/** Sem filtros informados: só os ativos, por nome. */
export type ConsultaCategorias = Paginacao &
  Partial<Filtros<(typeof ORDENACOES_CATEGORIA)[number]>>;
export type ConsultaServicos = Paginacao &
  Partial<Filtros<(typeof ORDENACOES_SERVICO)[number]>> & { categoriaId?: string };

/** Todo método recebe a barbearia do vínculo validado pela guarda. */
export abstract class RepositorioCategoria {
  abstract criar(
    barbeariaId: string,
    dados: DadosCategoria,
    agora: Date,
  ): Promise<ResultadoCriacaoCategoria>;
  abstract buscarPorId(barbeariaId: string, id: string): Promise<Categoria | undefined>;
  /** O estado vem da consulta; o padrão são as ativas. */
  abstract listarAtivas(
    barbeariaId: string,
    consulta: ConsultaCategorias,
  ): Promise<Pagina<Categoria>>;
}

export abstract class RepositorioServico {
  /** A categoria precisa ser da barbearia e estar ativa, conferido na mesma transação. */
  abstract criar(
    barbeariaId: string,
    dados: DadosServico,
    agora: Date,
  ): Promise<ResultadoCriacaoServico>;
  abstract buscarPorId(barbeariaId: string, id: string): Promise<Servico | undefined>;
  /** O estado vem da consulta; o padrão são os ativos. */
  abstract listarAtivos(barbeariaId: string, consulta: ConsultaServicos): Promise<Pagina<Servico>>;
}

export abstract class AlteracaoCategoria {
  /** Sem mudança real, devolve o estado atual sem tocar em `atualizadoEm`. */
  abstract alterar(
    barbeariaId: string,
    id: string,
    alteracao: AlteracaoDeCategoria,
    agora: Date,
  ): Promise<ResultadoAlteracaoCategoria>;
}

export abstract class AlteracaoServico {
  /**
   * Grava só o que mudou (sem mudança, `atualizadoEm` fica). Trocar de categoria exige que a nova
   * seja da barbearia e esteja ativa.
   */
  abstract alterar(
    barbeariaId: string,
    id: string,
    alteracao: AlteracaoDeServico,
    agora: Date,
  ): Promise<ResultadoAlteracaoServico>;
}
