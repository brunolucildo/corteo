import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { dataLocal, primeiroInstante } from '../../../shared/fuso.js';
import type { Relogio } from '../../../shared/relogio.js';
import {
  diaDaSemana,
  somarDias,
  type AgendaDosProfissionais,
  type ProfissionalDaAgenda,
} from '../../profissionais/index.js';
import { STATUS_AGENDAMENTO, type StatusAgendamento } from '../domain/agendamento.js';
import { contarPorDia, diasDoMes } from '../domain/contagem.js';
import type { ConsultasDaAgenda } from './portas-administrativas.js';
import type { AgendamentoResumido, VisaoDeAgendamentos } from './visao.js';

export const VISOES = ['dia', 'semana'] as const;
export type Visao = (typeof VISOES)[number];

export interface FiltroDaAgenda {
  visao: Visao;
  data?: string;
  profissionalId?: string;
}

export interface Agenda {
  fuso: string;
  hoje: string;
  de: string;
  ate: string;
  profissionais: ProfissionalDaAgenda[];
  agendamentos: AgendamentoResumido[];
}

/** A semana vai de domingo a sábado. */
export function periodoDaVisao(visao: Visao, data: string): { de: string; ate: string } {
  if (visao === 'dia') return { de: data, ate: data };
  const de = somarDias(data, -diaDaSemana(data));
  return { de, ate: somarDias(de, 6) };
}

/**
 * Agenda do administrador (spec 0014, R1 a R3): configuração de cada profissional e todos os
 * agendamentos do período, inclusive cancelados (a tela os oculta). Número fixo de consultas.
 */
export class ConsultarAgenda {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly consultas: ConsultasDaAgenda,
    private readonly profissionais: AgendaDosProfissionais,
    private readonly visao: VisaoDeAgendamentos,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  executar(barbeariaId: string, filtro: FiltroDaAgenda): Promise<Agenda> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const fuso = await this.fusos.executar(tx, barbeariaId);
      const hoje = dataLocal(this.relogio.agora(), fuso);
      const { de, ate } = periodoDaVisao(filtro.visao, filtro.data ?? hoje);
      const lidos = await this.consultas.noPeriodo(
        tx,
        barbeariaId,
        primeiroInstante(de, 0, fuso),
        primeiroInstante(ate, 24 * 60, fuso),
        filtro.profissionalId,
      );
      const profissionais = await this.profissionais.ler(
        tx,
        barbeariaId,
        {
          incluir: [...new Set(lidos.map((a) => a.profissionalId))],
          ...(filtro.profissionalId === undefined ? {} : { somente: filtro.profissionalId }),
        },
        de,
        ate,
      );
      const agendamentos = await this.visao.resumir(tx, barbeariaId, 'administrador', lidos);
      return { fuso, hoje, de, ate, profissionais, agendamentos };
    });
  }
}

export interface FiltroDaContagem {
  mes?: string;
  profissionalId?: string;
  servicoId?: string;
  status?: StatusAgendamento[];
}

export interface Contagem {
  mes: string;
  fuso: string;
  hoje: string;
  dias: { data: string; total: number }[];
}

/** Visão mensal: total por dia local. Sem filtro de status, cancelados não contam. */
export class ContarAgendamentosPorDia {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly consultas: ConsultasDaAgenda,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  executar(barbeariaId: string, { mes, status, ...filtro }: FiltroDaContagem): Promise<Contagem> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const fuso = await this.fusos.executar(tx, barbeariaId);
      const hoje = dataLocal(this.relogio.agora(), fuso);
      const doMes = mes ?? hoje.slice(0, 7);
      const dias = diasDoMes(doMes);
      const inicios = await this.consultas.inicios(tx, barbeariaId, {
        ...filtro,
        de: primeiroInstante(dias[0]!, 0, fuso),
        ate: primeiroInstante(dias.at(-1)!, 24 * 60, fuso),
        status: status ?? STATUS_AGENDAMENTO.filter((s) => s !== 'cancelado'),
      });
      return { mes: doMes, fuso, hoje, dias: contarPorDia(inicios, doMes, fuso) };
    });
  }
}
