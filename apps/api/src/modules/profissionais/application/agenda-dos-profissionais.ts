import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { TipoDeIndisponivel } from '../domain/horarios/agenda-do-dia.js';

export type { TipoDeIndisponivel };

/** Horas locais `HH:MM` (o fim pode ser `24:00`). */
export interface DiaDaAgenda {
  data: string;
  faixas: { inicio: string; fim: string }[];
  indisponiveis: { tipo: TipoDeIndisponivel; inicio: string; fim: string }[];
}

export interface ProfissionalDaAgenda {
  id: string;
  nome: string;
  ativo: boolean;
  dias: DiaDaAgenda[];
}

export interface RecorteDeProfissionais {
  /** Entram mesmo inativos (têm agendamento no período). */
  incluir: readonly string[];
  /** Só este, ativo ou não. */
  somente?: string;
}

/**
 * Contrato público (ADR 0003): a configuração de cada profissional num período, para a agenda do
 * administrador. Leitura em lote, sem trava.
 */
export abstract class AgendaDosProfissionais {
  abstract ler(
    tx: TransacaoBanco,
    barbeariaId: string,
    recorte: RecorteDeProfissionais,
    de: string,
    ate: string,
  ): Promise<ProfissionalDaAgenda[]>;
}
