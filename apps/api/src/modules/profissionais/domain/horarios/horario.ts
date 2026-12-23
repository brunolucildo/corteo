/** Horas em minutos a partir da meia-noite local e datas `AAAA-MM-DD` (spec 0008). */
export const MINUTOS_DO_DIA = 1440;
export const DATA_MINIMA = '2000-01-01';
export const DATA_MAXIMA = '2100-12-31';

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** `HH:MM` em minutos; `24:00` só vale como fim. `undefined` se inválido. */
export function lerMinuto(valor: unknown, fim: boolean): number | undefined {
  if (typeof valor !== 'string') return undefined;
  if (fim && valor === '24:00') return MINUTOS_DO_DIA;
  const partes = HORA.exec(valor);
  return partes ? Number(partes[1]) * 60 + Number(partes[2]) : undefined;
}

export function textoDoMinuto(minuto: number): string {
  const doisDigitos = (n: number): string => String(n).padStart(2, '0');
  return `${doisDigitos(Math.floor(minuto / 60))}:${doisDigitos(minuto % 60)}`;
}

/** Data existente no calendário, entre 2000-01-01 e 2100-12-31; `undefined` caso contrário. */
export function lerData(valor: unknown): string | undefined {
  if (typeof valor !== 'string' || !DATA.test(valor)) return undefined;
  if (valor < DATA_MINIMA || valor > DATA_MAXIMA) return undefined;
  const instante = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().startsWith(valor)
    ? valor
    : undefined;
}

export function somarDias(data: string, dias: number): string {
  const instante = new Date(`${data}T00:00:00Z`);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}

/** 0 (domingo) a 6 (sábado). */
export function diaDaSemana(data: string): number {
  return new Date(`${data}T00:00:00Z`).getUTCDay();
}

/** Intervalo `[inicio, fim)` dentro de um dia. */
export interface Trecho {
  inicioMinuto: number;
  fimMinuto: number;
}

/** Ordena e une os trechos que se tocam ou se sobrepõem. */
export function unirContiguos(trechos: readonly Trecho[]): Trecho[] {
  const unidos: Trecho[] = [];
  for (const { inicioMinuto, fimMinuto } of [...trechos].sort(
    (a, b) => a.inicioMinuto - b.inicioMinuto,
  )) {
    const ultimo = unidos.at(-1);
    if (ultimo && inicioMinuto <= ultimo.fimMinuto) {
      ultimo.fimMinuto = Math.max(ultimo.fimMinuto, fimMinuto);
    } else {
      unidos.push({ inicioMinuto, fimMinuto });
    }
  }
  return unidos;
}
