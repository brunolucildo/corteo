/** Reais digitados em pt-BR: milhar com ponto (opcional) e até duas casas depois da vírgula. */
const REAIS = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/**
 * Converte o texto em centavos sem passar por ponto flutuante; `null` se não for um valor válido
 * (negativo, mais de duas casas, ponto como decimal, letras ou grande demais).
 */
export function lerReais(texto: string): number | null {
  const partes = REAIS.exec(texto.trim());
  if (!partes) return null;
  const [, inteiros = '', decimais = ''] = partes;
  const centavos = Number(inteiros.replaceAll('.', '')) * 100 + Number(decimais.padEnd(2, '0'));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

/** Valor para o campo de edição (`4590` → `45,90`). */
export function textoDeCentavos(centavos: number): string {
  const resto = centavos % 100;
  return `${(centavos - resto) / 100},${String(resto).padStart(2, '0')}`;
}

const formatoMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Exibição (`4590` → `R$ 45,90`). */
export function formatarReais(centavos: number): string {
  return formatoMoeda.format(centavos / 100);
}
