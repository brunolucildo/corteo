import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { EventoDeAgendamento } from '../../../shared/eventos.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { OrigemAgendamento, StatusAgendamento } from '../domain/agendamento.js';
import type { Paginacao } from '../../../shared/paginacao.js';

export {
  MAXIMO_SERVICOS,
  QUALQUER_PROFISSIONAL,
  STATUS_AGENDAMENTO,
  type StatusAgendamento,
} from '../domain/agendamento.js';

export interface ItemAgendado {
  servicoId: string;
  nome: string;
  precoCentavos: number;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
}

export interface MudancaDeStatus {
  statusAnterior: StatusAgendamento | null;
  statusNovo: StatusAgendamento;
  atorContaId: string;
  atorPapel: Papel;
  ocorridoEm: Date;
}

export interface NovoAgendamento {
  clienteId: string;
  profissionalId: string;
  inicio: Date;
  fim: Date;
  status: StatusAgendamento;
  origem: OrigemAgendamento;
  observacoes: string | null;
  criadoPorContaId: string;
  chaveIdempotencia: string | null;
  resumoPedido: string | null;
  criadoEm: Date;
  /** Na ordem pedida. */
  itens: ItemAgendado[];
  mudanca: MudancaDeStatus;
}

export interface Agendamento {
  id: string;
  clienteId: string;
  profissionalId: string;
  inicio: Date;
  fim: Date;
  status: StatusAgendamento;
  origem: OrigemAgendamento;
  observacoes: string | null;
  motivoCancelamento: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
  itens: ItemAgendado[];
  historico: MudancaDeStatus[];
}

/** A linha do agendamento, sem itens nem histórico. */
export type LinhaDeAgendamento = Omit<Agendamento, 'itens' | 'historico'>;

/** O que a lista lê: sem texto livre e sem histórico. */
export type AgendamentoDaLista = Omit<
  Agendamento,
  'observacoes' | 'motivoCancelamento' | 'historico'
>;

export interface Cancelamento {
  motivo: string | null;
  mudanca: MudancaDeStatus;
}

/** O que o papel permite ver; vazio para o administrador. */
export interface Escopo {
  profissionalId?: string;
  clienteId?: string;
}

/** Filtros e escopo são somados: um filtro nunca amplia o escopo. */
export type RecorteDeAgendamentos = Paginacao & {
  direcao: 'asc' | 'desc';
  inicioDe?: Date;
  inicioAntesDe?: Date;
  profissionalId?: string;
  clienteId?: string;
  servicoId?: string;
  status?: StatusAgendamento[];
  escopo: Escopo;
};

/** Só o que a disponibilidade precisa: nada de quem é o agendamento. */
export interface OcupacaoDoProfissional {
  profissionalId: string;
  inicio: Date;
  fim: Date;
}

/** Grupo `agendamentos`: só identificadores, sem detalhes. */
export interface AuditoriaAgendamento {
  acao: 'agendamento.criado' | 'agendamento.cancelado' | 'agendamento.alterado';
  agendamentoId: string;
  atorContaId: string;
  ocorridaEm: Date;
  /** Na edição, só os NOMES dos campos alterados. */
  campos?: string[];
}

/**
 * Todo método roda na transação aberta pelo caso de uso (`comBarbearia`) e filtra pela barbearia do
 * vínculo validado pela guarda, além da RLS.
 */
export abstract class RepositorioAgendamento {
  /** Serializa, até o fim da transação, os pedidos com a mesma chave da mesma conta. */
  abstract travarChave(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    chave: string,
  ): Promise<void>;
  abstract buscarPorChave(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    chave: string,
  ): Promise<{ id: string; resumoPedido: string } | undefined>;
  /**
   * Grava o agendamento, os itens e a primeira mudança de status. Lança `ConflitoDeHorarioError`; a
   * transação fica abortada.
   */
  abstract inserir(tx: TransacaoBanco, barbeariaId: string, novo: NovoAgendamento): Promise<string>;
  abstract buscar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Agendamento | undefined>;
  /** Trava a linha (`FOR NO KEY UPDATE`) até o fim da transação. */
  abstract travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<LinhaDeAgendamento | undefined>;
  /** Muda o status para `cancelado` e registra a mudança. Exige a linha travada antes. */
  abstract cancelar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    cancelamento: Cancelamento,
  ): Promise<void>;
  /** Por início, com desempate por `id`. */
  abstract listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    recorte: RecorteDeAgendamentos,
  ): Promise<{ itens: AgendamentoDaLista[]; total: number }>;
  /**
   * Períodos dos agendamentos não cancelados que alcançam `[de, ate)`, sem trava. `exceto` é o
   * agendamento a desconsiderar.
   */
  abstract ocupacoes(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: string[],
    de: Date,
    ate: Date,
    exceto?: string,
  ): Promise<OcupacaoDoProfissional[]>;
  /** Agendamentos não cancelados com início em `[de, ate)`, por profissional. */
  abstract cargaDoDia(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: string[],
    de: Date,
    ate: Date,
  ): Promise<Map<string, number>>;
  /** Grava na tabela de eventos, na transação do dado. */
  abstract registrarEvento(
    tx: TransacaoBanco,
    evento: EventoDeAgendamento,
    ocorridoEm: Date,
  ): Promise<void>;
  abstract auditar(
    tx: TransacaoBanco,
    barbeariaId: string,
    registro: AuditoriaAgendamento,
  ): Promise<void>;
}
