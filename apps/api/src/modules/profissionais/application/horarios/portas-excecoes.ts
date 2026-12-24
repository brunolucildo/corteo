import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import type { Paginacao } from '../../../../shared/paginacao.js';
import type { RegrasDeHorario } from '../../domain/horarios/disponibilidade.js';
import type {
  DadosAusencia,
  DadosBloqueio,
  DadosFolga,
  TipoAusencia,
} from '../../domain/horarios/excecoes.js';

export type ExcecoesDoPeriodo = Pick<RegrasDeHorario, 'folgas' | 'bloqueios'> & {
  ausencias: readonly { dataInicio: string; dataFim: string; tipo: TipoAusencia }[];
};

/** Folgas, ausências e bloqueios que alcançam algum dia de `[de, ate]`, sem motivo. */
export abstract class ExcecoesNoPeriodo {
  abstract ler(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    de: string,
    ate: string,
  ): Promise<ExcecoesDoPeriodo>;
  /** De vários profissionais numa leitura só; há uma entrada para cada id pedido. */
  abstract lerEmLote(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: readonly string[],
    de: string,
    ate: string,
  ): Promise<Map<string, ExcecoesDoPeriodo>>;
}

/** Pelo fim de cada exceção em relação a hoje, no fuso da barbearia. */
export const PERIODOS = ['atuais', 'passados', 'todos'] as const;
export type Periodo = (typeof PERIODOS)[number];
export type ConsultaExcecoes = Paginacao & { periodo: Periodo };

export type Registro<D> = D & { id: string; criadoEm: Date; atualizadoEm: Date };

/** Um tipo de exceção de um profissional. Escritas exigem o profissional travado antes. */
export abstract class RepositorioExcecao<D> {
  abstract inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    dados: D,
    agora: Date,
  ): Promise<Registro<D>>;
  abstract listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    consulta: ConsultaExcecoes,
    hoje: string,
  ): Promise<{ itens: Registro<D>[]; total: number }>;
  /** Só devolve o que é deste profissional nesta barbearia. */
  abstract buscar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<Registro<D> | undefined>;
  abstract atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
    dados: D,
    agora: Date,
  ): Promise<Registro<D>>;
  abstract remover(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<void>;
}

export abstract class RepositorioFolgas extends RepositorioExcecao<DadosFolga> {}
export abstract class RepositorioAusencias extends RepositorioExcecao<DadosAusencia> {}
export abstract class RepositorioBloqueios extends RepositorioExcecao<DadosBloqueio> {}
