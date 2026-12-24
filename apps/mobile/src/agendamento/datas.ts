// Datas `AAAA-MM-DD` são dias de calendário da barbearia: a conta é em UTC, sem o fuso do aparelho.

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Hoje e os 7 dias seguintes: a janela do cliente (spec 0012). */
export const DIAS_DA_JANELA = 8;

const comoUtc = (data: string): Date => new Date(`${data}T00:00:00Z`);

export function somarDias(data: string, dias: number): string {
  const instante = comoUtc(data);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}

export function diasDaJanela(hoje: string): string[] {
  return Array.from({ length: DIAS_DA_JANELA }, (_, i) => somarDias(hoje, i));
}

const nomeDoDia = (data: string): string => SEMANA[comoUtc(data).getUTCDay()] ?? '';

/** `qua 23/12`. */
export function dataCurta(data: string): string {
  return `${nomeDoDia(data).slice(0, 3)} ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

/** `quarta, 23 de dezembro`: é o que o leitor de tela anuncia. */
export function dataPorExtenso(data: string): string {
  const mes = MESES[comoUtc(data).getUTCMonth()] ?? '';
  return `${nomeDoDia(data)}, ${Number(data.slice(8, 10))} de ${mes}`;
}

/** Dia e hora de um instante no fuso da barbearia (nunca no do aparelho). */
export function noFuso(instante: string, fuso: string): { data: string; hora: string } {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instante));
  const parte = (tipo: Intl.DateTimeFormatPartTypes): string =>
    partes.find((p) => p.type === tipo)?.value ?? '';
  return {
    data: `${parte('year')}-${parte('month')}-${parte('day')}`,
    hora: `${parte('hour')}:${parte('minute')}`,
  };
}
