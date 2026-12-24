/** `R$ 1.234,50` sem `Intl`: a entrada é sempre em centavos inteiros (ADR 0027). */
export function formatarReais(centavos: number): string {
  const reais = String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${reais},${String(centavos % 100).padStart(2, '0')}`;
}
