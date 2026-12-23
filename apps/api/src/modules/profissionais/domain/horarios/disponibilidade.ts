import { minutoLocal, primeiroInstante } from '../../../../shared/fuso.js';
import {
  MINUTOS_DO_DIA,
  diaDaSemana,
  textoDoMinuto,
  unirContiguos,
  type Trecho,
} from './horario.js';

export type TrechoDoDia = Trecho & { diaSemana: number };

/** Tudo o que define quando um profissional pode receber agendamentos (BUSINESS §6.1). */
export interface RegrasDeHorario {
  faixas: readonly TrechoDoDia[];
  intervalos: readonly TrechoDoDia[];
  folgas: readonly { data: string }[];
  ausencias: readonly { dataInicio: string; dataFim: string }[];
  bloqueios: readonly (Trecho & { data: string })[];
}

/** `inicio`/`fim` são hora local (`HH:MM`, fim até `24:00`); `inicioEm`/`fimEm`, os instantes. */
export interface Janela {
  inicio: string;
  fim: string;
  inicioEm: Date;
  fimEm: Date;
}

function subtrair(janelas: Trecho[], corte: Trecho): Trecho[] {
  return janelas.flatMap((janela) =>
    [
      {
        inicioMinuto: janela.inicioMinuto,
        fimMinuto: Math.min(janela.fimMinuto, corte.inicioMinuto),
      },
      {
        inicioMinuto: Math.max(janela.inicioMinuto, corte.fimMinuto),
        fimMinuto: janela.fimMinuto,
      },
    ].filter((parte) => parte.inicioMinuto < parte.fimMinuto),
  );
}

/**
 * Janelas livres de um dia no fuso da barbearia, sem olhar agendamentos (Fase 2). Folga ou ausência
 * zeram o dia; intervalos e bloqueios recortam a jornada.
 */
export function calcularDisponibilidadeConfigurada(
  regras: RegrasDeHorario,
  data: string,
  fuso: string,
): Janela[] {
  const semExpediente =
    regras.folgas.some((folga) => folga.data === data) ||
    regras.ausencias.some((a) => a.dataInicio <= data && data <= a.dataFim);
  if (semExpediente) return [];

  const dia = diaDaSemana(data);
  const cortes = [
    ...regras.intervalos.filter((i) => i.diaSemana === dia),
    ...regras.bloqueios.filter((b) => b.data === data),
  ];
  const livres = cortes.reduce(
    subtrair,
    unirContiguos(regras.faixas.filter((f) => f.diaSemana === dia)),
  );

  return livres.flatMap(({ inicioMinuto, fimMinuto }) => {
    const inicioEm = primeiroInstante(data, inicioMinuto, fuso);
    const fimEm = primeiroInstante(data, fimMinuto, fuso);
    // Janela inteiramente dentro de um salto de horário de verão deixa de existir.
    if (inicioEm >= fimEm) return [];
    return [
      {
        inicio: textoDoMinuto(minutoLocal(data, inicioEm, fuso)),
        // 24:00 inexistente (salto à meia-noite) avançaria para 25:00.
        fim: textoDoMinuto(Math.min(minutoLocal(data, fimEm, fuso), MINUTOS_DO_DIA)),
        inicioEm,
        fimEm,
      },
    ];
  });
}
