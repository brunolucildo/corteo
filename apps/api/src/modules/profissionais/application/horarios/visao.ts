import { textoDoMinuto, type Trecho } from '../../domain/horarios/horario.js';
import type { DiaDeTrabalho } from '../../domain/horarios/jornada.js';

export interface TrechoVisto {
  inicio: string;
  fim: string;
}

export interface DiaVisto {
  diaSemana: number;
  faixas: TrechoVisto[];
  intervalos: TrechoVisto[];
}

const verTrecho = ({ inicioMinuto, fimMinuto }: Trecho): TrechoVisto => ({
  inicio: textoDoMinuto(inicioMinuto),
  fim: textoDoMinuto(fimMinuto),
});

export function verDia(diaSemana: number, { faixas, intervalos }: DiaDeTrabalho): DiaVisto {
  return { diaSemana, faixas: faixas.map(verTrecho), intervalos: intervalos.map(verTrecho) };
}
