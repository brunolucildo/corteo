import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const CABECALHO_CORRELACAO = 'x-correlation-id';
const PADRAO_ID_SEGURO = /^[A-Za-z0-9._-]{8,64}$/;

export type RequisicaoCorrelacionada = Request & { correlationId?: string };

export function idCorrelacaoValido(valor: unknown): valor is string {
  return typeof valor === 'string' && PADRAO_ID_SEGURO.test(valor);
}

export function resolverIdCorrelacao(recebido: unknown): string {
  return idCorrelacaoValido(recebido) ? recebido : randomUUID();
}

export function obterIdCorrelacao(req: RequisicaoCorrelacionada): string {
  return req.correlationId ?? 'desconhecido';
}

export function middlewareCorrelacao(
  req: RequisicaoCorrelacionada,
  res: Response,
  proximo: NextFunction,
): void {
  const id = resolverIdCorrelacao(req.headers[CABECALHO_CORRELACAO]);
  req.correlationId = id;
  res.setHeader('X-Correlation-Id', id);
  proximo();
}
