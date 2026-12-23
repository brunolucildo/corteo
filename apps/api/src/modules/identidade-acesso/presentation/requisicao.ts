import type { Request } from 'express';

export function objeto(corpo: unknown): Record<string, unknown> {
  return typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo)
    ? (corpo as Record<string, unknown>)
    : {};
}

export function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' ? valor : undefined;
}

export function cabecalho(req: Request, nome: string): string | undefined {
  const valor = req.headers[nome];
  return typeof valor === 'string' ? valor : undefined;
}

/** IP da requisição (respeita `trust proxy`); `::ffff:` do IPv4 mapeado é removido para unificar a chave. */
export function origemDe(req: Request): string {
  return (req.ip ?? '').replace(/^::ffff:/i, '');
}
