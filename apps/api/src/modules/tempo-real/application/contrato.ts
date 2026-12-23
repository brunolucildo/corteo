import type { Papel } from '../../../shared/autenticacao/papel.js';

/** Contrato de `GET /v1/eventos` (spec 0013): só identificadores, tipo e instante. */
export const TIPOS_DE_AGENDAMENTO = [
  'agendamento.criado',
  'agendamento.alterado',
  'agendamento.cancelado',
  'agendamento.status_alterado',
] as const;
export type TipoDeAgendamento = (typeof TIPOS_DE_AGENDAMENTO)[number];

export const MOTIVOS_DE_ENCERRAMENTO = [
  'sessao_expirada',
  'acesso_alterado',
  'limite',
  'servidor',
] as const;
export type MotivoEncerramento = (typeof MOTIVOS_DE_ENCERRAMENTO)[number];

interface Base {
  id: string;
  instante: string;
}

export interface EventoDeAgendamentoTempoReal extends Base {
  tipo: TipoDeAgendamento;
  agendamentoId: string;
  profissionalId: string;
  /** Datas locais da barbearia, inclusivas. */
  dataInicio: string;
  dataFim: string;
}

export interface EventoDeDisponibilidade extends Base {
  tipo: 'disponibilidade.alterada';
  profissionalId: string;
  /** `null` nas duas: vale para qualquer data. */
  dataInicio: string | null;
  dataFim: string | null;
}

export interface EventoConexaoAberta extends Base {
  tipo: 'conexao.aberta';
}

export interface EventoConexaoEncerrada extends Base {
  tipo: 'conexao.encerrada';
  motivo: MotivoEncerramento;
}

export type EventoTempoReal =
  | EventoDeAgendamentoTempoReal
  | EventoDeDisponibilidade
  | EventoConexaoAberta
  | EventoConexaoEncerrada;

/** A quem o evento se destina. Usado só no filtro: nunca vai ao cliente. */
export type Destino =
  | { tipo: 'agendamento'; barbeariaId: string; profissionalIds: string[]; clienteId: string }
  | { tipo: 'barbearia'; barbeariaId: string }
  | { tipo: 'conta'; barbeariaId: string; contaId: string };

export interface Envio {
  destino: Destino;
  evento: EventoTempoReal;
}

/** Quem está do outro lado de uma conexão. */
export interface Assinante {
  barbeariaId: string;
  contaId: string;
  papel: Papel;
  profissionalId?: string | undefined;
  clienteId?: string | undefined;
}
