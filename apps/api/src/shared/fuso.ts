/**
 * Conversões entre hora local de um fuso IANA e instantes, só com `Intl` (spec 0008). Datas são
 * `AAAA-MM-DD`; minutos contam a partir da meia-noite local (1440 = meia-noite do dia seguinte).
 */
const MINUTO = 60_000;
const FOLGA_DE_BUSCA = 36 * 60 * MINUTO;

const formatadores = new Map<string, Intl.DateTimeFormat>();

function formatadorDe(fuso: string): Intl.DateTimeFormat {
  let formatador = formatadores.get(fuso);
  if (!formatador) {
    formatador = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatadores.set(fuso, formatador);
  }
  return formatador;
}

/** O que o relógio local marca no instante, expresso como se fosse UTC (sem milissegundos). */
function relogioLocal(instanteMs: number, fuso: string): number {
  const partes: Record<string, number> = {};
  for (const { type, value } of formatadorDe(fuso).formatToParts(instanteMs)) {
    partes[type] = Number(value);
  }
  return Date.UTC(
    partes['year']!,
    partes['month']! - 1,
    partes['day'],
    partes['hour'],
    partes['minute'],
    partes['second'],
  );
}

const meiaNoiteUtc = (data: string): number => Date.parse(`${data}T00:00:00Z`);

/**
 * Primeiro instante em que o relógio local é maior ou igual à hora pedida: hora inexistente (início
 * do horário de verão) avança para o fim do salto; hora repetida usa a primeira ocorrência.
 */
export function primeiroInstante(data: string, minuto: number, fuso: string): Date {
  const alvo = meiaNoiteUtc(data) + minuto * MINUTO;
  const [cedo, tarde] = [alvo - FOLGA_DE_BUSCA, alvo + FOLGA_DE_BUSCA]
    .map((referencia) => alvo - (relogioLocal(referencia, fuso) - referencia))
    .sort((a, b) => a - b) as [number, number];
  const exato = [cedo, tarde].find((candidato) => relogioLocal(candidato, fuso) === alvo);
  if (exato !== undefined) return new Date(exato);
  // Hora inexistente: a transição está entre os dois candidatos (busca binária por minuto).
  let antes = cedo;
  let depois = tarde;
  while (depois - antes > MINUTO) {
    const meio = antes + Math.floor((depois - antes) / (2 * MINUTO)) * MINUTO;
    if (relogioLocal(meio, fuso) >= alvo) depois = meio;
    else antes = meio;
  }
  return new Date(depois);
}

/** Minutos que o relógio local marca no instante, contados da meia-noite de `data`. */
export function minutoLocal(data: string, instante: Date, fuso: string): number {
  return Math.floor((relogioLocal(instante.getTime(), fuso) - meiaNoiteUtc(data)) / MINUTO);
}

/** Data local (`AAAA-MM-DD`) do instante no fuso. */
export function dataLocal(instante: Date, fuso: string): string {
  return new Date(relogioLocal(instante.getTime(), fuso)).toISOString().slice(0, 10);
}
