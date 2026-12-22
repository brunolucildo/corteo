import type { NextFunction, Response } from 'express';
import { caminhoSemQuery } from './caminho.js';
import { obterIdCorrelacao, type RequisicaoCorrelacionada } from './correlacao.js';
import type { LoggerJson } from './logger-json.js';

export function criarMiddlewareLogRequisicao(logger: LoggerJson) {
  return (req: RequisicaoCorrelacionada, res: Response, proximo: NextFunction): void => {
    const inicio = process.hrtime.bigint();
    res.on('finish', () => {
      const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6;
      logger.info('requisicao', {
        metodo: req.method,
        caminho: caminhoSemQuery(req.originalUrl),
        status: res.statusCode,
        duracaoMs: Math.round(duracaoMs * 100) / 100,
        correlationId: obterIdCorrelacao(req),
      });
    });
    proximo();
  };
}
