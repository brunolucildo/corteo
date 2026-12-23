// Conversões e textos das telas de horários. Datas `AAAA-MM-DD` são locais da barbearia: nunca
// passam pelo fuso do navegador (as contas são em UTC, só como calendário).

export const NOMES_DOS_DIAS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;

/** `input type="time"` não tem `24:00`: `00:00` no fim é a meia-noite do fim do dia. */
export function fimParaApi(valor: string): string {
  return valor === '00:00' ? '24:00' : valor;
}

export function fimParaCampo(valor: string): string {
  return valor === '24:00' ? '00:00' : valor;
}

const FORMATO_DATA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** `2027-01-10` → `10/01/2027`. */
export function formatarData(data: string): string {
  return FORMATO_DATA.format(new Date(`${data}T00:00:00Z`));
}

/** `2027-01-10` → `Domingo, 10/01/2027`. */
export function formatarDataComDia(data: string): string {
  const diaSemana = new Date(`${data}T00:00:00Z`).getUTCDay();
  return `${NOMES_DOS_DIAS[diaSemana]}, ${formatarData(data)}`;
}

export function somarDias(data: string, dias: number): string {
  const instante = new Date(`${data}T00:00:00Z`);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}
