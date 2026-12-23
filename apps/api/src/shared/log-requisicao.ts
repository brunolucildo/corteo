import type { NextFunction, Response } from 'express';
import { caminhoSemQuery } from './caminho.js';
import { obterIdCorrelacao, type RequisicaoCorrelacionada } from './correlacao.js';
import type { LoggerJson } from './logger-json.js';

export function criarMiddlewareLogRequisicao(logger: LoggerJson) {
  return (req: RequisicaoCorrelacionada, res: Response, proximo: NextFunction): void => {
    const inicio = process.hrtime.bigint();
    let registrado = false;
    const registrar = (abortada: boolean) => {
      if (registrado) return;
      registrado = true;
      const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      logger.info('requisicao', {
        metodo: req.method,
        caminho: caminhoSemQuery(req.originalUrl),
        status: res.statusCode,
        duracaoMs: Math.round(duracaoMs * 100) / 100,
        correlationId: obterIdCorrelacao(req),
        ...(abortada && { abortada }),
      });
    };
    res.on('finish', () => registrar(false));
    // Conexão encerrada pelo cliente (ex.: o fluxo SSE) não dispara `finish`.
    res.on('close', () => registrar(true));
    proximo();
  };
}
