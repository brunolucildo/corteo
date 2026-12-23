import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import type { TrechoDoDia } from '../../domain/horarios/disponibilidade.js';
import type { Trecho } from '../../domain/horarios/horario.js';

export type ListaDoDia = 'faixas' | 'intervalos';

export interface Jornada {
  faixas: TrechoDoDia[];
  intervalos: TrechoDoDia[];
}

/**
 * Todo método roda na transação do caso de uso (`comBarbearia`) e filtra pela barbearia, além da
 * RLS. Escritas exigem o profissional travado antes, na mesma transação.
 */
export abstract class RepositorioJornada {
  /** A semana toda, em ordem de dia e de início. */
  abstract ler(tx: TransacaoBanco, barbeariaId: string, profissionalId: string): Promise<Jornada>;
  /** A semana de vários profissionais numa leitura só; há uma entrada para cada id pedido. */
  abstract lerEmLote(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: readonly string[],
  ): Promise<Map<string, Jornada>>;
  abstract substituirDia(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    diaSemana: number,
    lista: ListaDoDia,
    trechos: readonly Trecho[],
    agora: Date,
  ): Promise<void>;
}
