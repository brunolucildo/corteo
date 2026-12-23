/** Leitura defensiva do corpo JSON: nada é convertido; o que não tem o tipo esperado é ignorado. */
export function objeto(corpo: unknown): Record<string, unknown> {
  return typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo)
    ? (corpo as Record<string, unknown>)
    : {};
}

export function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' ? valor : undefined;
}
