import type { RegrasDeHorario } from './disponibilidade.js';
import type { TipoAusencia } from './excecoes.js';
import { MINUTOS_DO_DIA, diaDaSemana, unirContiguos, type Trecho } from './horario.js';

export type TipoDeIndisponivel = 'intervalo' | 'folga' | 'bloqueio' | TipoAusencia;

export type RegrasComTipoDeAusencia = Omit<RegrasDeHorario, 'ausencias'> & {
  ausencias: readonly { dataInicio: string; dataFim: string; tipo: TipoAusencia }[];
};

export interface DiaDetalhado {
  /** Jornada do dia, com as faixas contíguas unidas. */
  faixas: Trecho[];
  /** O que tira horário, por início, sem recorte pela jornada e sem motivo (spec 0014, R3). */
  indisponiveis: (Trecho & { tipo: TipoDeIndisponivel })[];
}

export function detalharDia(regras: RegrasComTipoDeAusencia, data: string): DiaDetalhado {
  const dia = diaDaSemana(data);
  const diaTodo = (tipo: TipoDeIndisponivel) => ({
    tipo,
    inicioMinuto: 0,
    fimMinuto: MINUTOS_DO_DIA,
  });
  const trecho = (tipo: TipoDeIndisponivel, { inicioMinuto, fimMinuto }: Trecho) => ({
    tipo,
    inicioMinuto,
    fimMinuto,
  });
  const indisponiveis = [
    ...regras.folgas.filter((f) => f.data === data).map(() => diaTodo('folga')),
    ...regras.ausencias
      .filter((a) => a.dataInicio <= data && data <= a.dataFim)
      .map((a) => diaTodo(a.tipo)),
    ...regras.bloqueios.filter((b) => b.data === data).map((b) => trecho('bloqueio', b)),
    ...regras.intervalos.filter((i) => i.diaSemana === dia).map((i) => trecho('intervalo', i)),
  ];
  return {
    faixas: unirContiguos(regras.faixas.filter((f) => f.diaSemana === dia)),
    // `sort` é estável: no empate vale a ordem acima.
    indisponiveis: indisponiveis.sort((a, b) => a.inicioMinuto - b.inicioMinuto),
  };
}
