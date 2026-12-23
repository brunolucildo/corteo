import { minutoLocal, primeiroInstante } from '../../../../shared/fuso.js';
import { calcularFim } from '../agendamento.js';

/** Faixa de trabalho em minutos locais, com as contíguas já unidas. */
export interface Faixa {
  inicioMinuto: number;
  fimMinuto: number;
}

export interface Ocupacao {
  inicio: Date;
  fim: Date;
}

export interface InicioDaGrade {
  inicio: Date;
  /** Hora local, em minutos desde a meia-noite. */
  minuto: number;
}

/**
 * Inícios de uma faixa: passos em minutos LOCAIS a partir do começo dela (a âncora), de modo que
 * intervalo, bloqueio e agendamento retiram inícios sem deslocar a grade. A hora que o relógio pula
 * (horário de verão) é descartada; a repetida vale só na primeira vez.
 */
export function calcularGrade(
  data: string,
  faixa: Faixa,
  intervaloMinutos: number,
  fuso: string,
): InicioDaGrade[] {
  const grade: InicioDaGrade[] = [];
  for (let minuto = faixa.inicioMinuto; minuto < faixa.fimMinuto; minuto += intervaloMinutos) {
    const inicio = primeiroInstante(data, minuto, fuso);
    if (minutoLocal(data, inicio, fuso) === minuto) grade.push({ inicio, minuto });
  }
  return grade;
}

/** `[inicio, fim)` cruza algum período ocupado? */
export function estaOcupado(ocupacoes: readonly Ocupacao[], inicio: Date, fim: Date): boolean {
  return ocupacoes.some((ocupado) => ocupado.inicio < fim && inicio < ocupado.fim);
}

export interface RegrasDoInicio {
  servicos: Parameters<typeof calcularFim>[1];
  ocupacoes: readonly Ocupacao[];
  /** O intervalo cabe na disponibilidade configurada? */
  cabe: (inicio: Date, fim: Date) => boolean;
}

/** O atendimento inteiro (com o adicional) cabe e não cruza agendamento. */
export function inicioLivre(inicio: Date, { servicos, ocupacoes, cabe }: RegrasDoInicio): boolean {
  const fim = calcularFim(inicio, servicos);
  return cabe(inicio, fim) && !estaOcupado(ocupacoes, inicio, fim);
}
