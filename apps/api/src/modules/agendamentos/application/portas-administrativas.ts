import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { StatusAgendamento } from '../domain/agendamento.js';
import type { AgendamentoDaLista, ItemAgendado } from './portas.js';

export interface EdicaoGravada {
  profissionalId: string;
  inicio: Date;
  fim: Date;
  observacoes: string | null;
  atualizadoEm: Date;
  /** Ids de serviço dos itens apagados. */
  removidos: string[];
  /** Entram depois do último item, nesta ordem. */
  novos: ItemAgendado[];
}

export abstract class EdicaoDeAgendamentos {
  /**
   * Exige a linha e os profissionais travados. Lança `ConflitoDeHorarioError`; a transação fica
   * abortada.
   */
  abstract atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    edicao: EdicaoGravada,
  ): Promise<void>;
}

export interface FiltroDeContagem {
  de: Date;
  ate: Date;
  profissionalId?: string;
  servicoId?: string;
  status: readonly StatusAgendamento[];
}

/** Leituras da agenda do administrador, sem paginação e sem texto livre. */
export abstract class ConsultasDaAgenda {
  /** Todos os que cruzam `[de, ate)`, de qualquer status, por início. */
  abstract noPeriodo(
    tx: TransacaoBanco,
    barbeariaId: string,
    de: Date,
    ate: Date,
    profissionalId?: string,
  ): Promise<AgendamentoDaLista[]>;
  /** Inícios em `[de, ate)`. */
  abstract inicios(
    tx: TransacaoBanco,
    barbeariaId: string,
    filtro: FiltroDeContagem,
  ): Promise<Date[]>;
}
