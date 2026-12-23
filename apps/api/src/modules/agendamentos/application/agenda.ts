import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { primeiroInstante } from '../../../shared/fuso.js';
import {
  intervaloCabeNasJanelas,
  type DiaDeHorarios,
  type ProfissionaisDaBarbearia,
} from '../../profissionais/index.js';
import type { RegrasDoInicio } from '../domain/disponibilidade/grade.js';
import type { RepositorioAgendamento } from './portas.js';

export interface PeriodoDaAgenda {
  fuso: string;
  profissionalIds: string[];
  de: string;
  ate: string;
  /** Agendamento a desconsiderar (edição e reagendamento). */
  exceto?: string;
}

export interface AgendaDoProfissional {
  dia(data: string): DiaDeHorarios;
  /** As regras de "cabe e não cruza" daquele dia, para estes serviços. */
  regras(data: string, servicos: RegrasDoInicio['servicos']): RegrasDoInicio;
}

/**
 * O que a consulta de horários e a escolha automática leem de cada profissional: configuração (0008)
 * e períodos ocupados, em lote e sem trava. A criação confere de novo, já com as travas.
 */
export class LeituraDaAgenda {
  constructor(
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly agendamentos: RepositorioAgendamento,
  ) {}

  async ler(
    tx: TransacaoBanco,
    barbeariaId: string,
    { fuso, profissionalIds, de, ate, exceto }: PeriodoDaAgenda,
  ): Promise<Map<string, AgendaDoProfissional>> {
    if (profissionalIds.length === 0) return new Map();
    const horarios = await this.profissionais.horariosDe(tx, barbeariaId, profissionalIds, de, ate);
    const ocupacoes = await this.agendamentos.ocupacoes(
      tx,
      barbeariaId,
      profissionalIds,
      primeiroInstante(de, 0, fuso),
      primeiroInstante(ate, 24 * 60, fuso),
      exceto,
    );
    return new Map(
      profissionalIds.map((id) => {
        const dias = horarios.get(id);
        const doProfissional = ocupacoes.filter((o) => o.profissionalId === id);
        const dia = (data: string): DiaDeHorarios => dias?.get(data) ?? { faixas: [], janelas: [] };
        return [
          id,
          {
            dia,
            regras: (data, servicos) => {
              const { janelas } = dia(data);
              return {
                servicos,
                ocupacoes: doProfissional,
                cabe: (inicio, fim) => intervaloCabeNasJanelas(janelas, inicio, fim),
              };
            },
          },
        ];
      }),
    );
  }
}
