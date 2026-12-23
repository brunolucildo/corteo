import { primeiroInstante } from '../../../shared/fuso.js';

/** Todas as datas de um mês `AAAA-MM`. */
export function diasDoMes(mes: string): string[] {
  const [ano, numero] = mes.split('-').map(Number) as [number, number];
  const quantos = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  return Array.from({ length: quantos }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`);
}

/** Quantos inícios caem em cada dia local do mês; o que está fora do mês não conta. */
export function contarPorDia(
  inicios: readonly Date[],
  mes: string,
  fuso: string,
): { data: string; total: number }[] {
  return diasDoMes(mes).map((data) => {
    const de = primeiroInstante(data, 0, fuso);
    const ate = primeiroInstante(data, 24 * 60, fuso);
    return { data, total: inicios.filter((inicio) => inicio >= de && inicio < ate).length };
  });
}
