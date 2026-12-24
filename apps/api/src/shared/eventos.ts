import type { Papel } from './autenticacao/papel.js';

/** Eventos de domínio em processo (ADR 0003). Só identificadores: nunca dado pessoal. */
export interface EventoDominio {
  nome: string;
}

/** Uma conta passou a ser cliente de uma barbearia (spec 0005); o consumidor precisa ser idempotente. */
export interface VinculoDeClienteCriado extends EventoDominio {
  nome: 'VinculoDeClienteCriado';
  vinculoId: string;
  contaId: string;
  tenantId: string;
  /** Quem causou o vínculo: a própria conta (entrada por código) ou o administrador. */
  atorContaId: string;
}

/** O que os eventos de agendamento carregam: identificadores e horários, nunca nome ou texto. */
export interface DadosDeEventoDeAgendamento {
  tenantId: string;
  agendamentoId: string;
  clienteId: string;
  profissionalId: string;
  /** ISO 8601 em UTC. */
  inicio: string;
  fim: string;
  atorContaId: string;
  /** Quem agiu: os avisos ao cliente dependem disso. */
  atorPapel: Papel;
}

export interface AgendamentoCriado extends EventoDominio, DadosDeEventoDeAgendamento {
  nome: 'AgendamentoCriado';
}

export interface AgendamentoCancelado extends EventoDominio, DadosDeEventoDeAgendamento {
  nome: 'AgendamentoCancelado';
}

/** Qualquer edição gravada (spec 0014; a 0017 também publica). */
export interface AgendamentoAlterado extends EventoDominio, DadosDeEventoDeAgendamento {
  nome: 'AgendamentoAlterado';
  /** Como era, para avisar o profissional e as datas antigas. */
  anterior: { profissionalId: string; inicio: string; fim: string };
  /** O início mudou (R16). */
  mudouHorario: boolean;
  mudouProfissional: boolean;
}

export type EventoDeAgendamento = AgendamentoCriado | AgendamentoCancelado | AgendamentoAlterado;

/** Sem produtor até a spec 0019. */
export interface AgendamentoStatusAlterado extends EventoDominio, DadosDeEventoDeAgendamento {
  nome: 'AgendamentoStatusAlterado';
  /** `true` quando a mudança devolve o horário à agenda. */
  liberouHorario: boolean;
}

/** Jornada ou exceção do profissional mudou (spec 0013). Sem datas: vale para qualquer data. */
export interface DisponibilidadeDoProfissionalAlterada extends EventoDominio {
  nome: 'DisponibilidadeDoProfissionalAlterada';
  tenantId: string;
  profissionalId: string;
  /** Datas locais da barbearia (`AAAA-MM-DD`), inclusivas. */
  dataInicio: string | null;
  dataFim: string | null;
}

/**
 * Porta mínima de publicação. Publique só DEPOIS do commit. `publicar` espera os consumidores e nunca
 * lança. Sem garantia de entrega na Fase 1 (queda do processo perde o evento;
 * o job que consome a tabela de eventos é da 0020).
 */
export abstract class PublicadorEventos {
  abstract assinar<E extends EventoDominio>(
    nome: E['nome'],
    consumidor: (evento: E) => Promise<void>,
  ): void;

  abstract publicar<E extends EventoDominio>(evento: E): Promise<void>;
}
