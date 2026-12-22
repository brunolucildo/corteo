import type { INestApplication } from '@nestjs/common';
import { middlewareCorrelacao } from './correlacao.js';
import { FiltroProblema } from './filtro-problema.js';
import { LoggerJson } from './logger-json.js';
import { criarMiddlewareLogRequisicao } from './log-requisicao.js';

export const PREFIXO_GLOBAL = 'v1';

export function configurarApp(app: INestApplication): void {
  const logger = new LoggerJson();
  app.use(middlewareCorrelacao);
  app.use(criarMiddlewareLogRequisicao(logger));
  app.useGlobalFilters(new FiltroProblema(logger));
  app.setGlobalPrefix(PREFIXO_GLOBAL);
  const origemWeb = process.env['WEB_ORIGEM'];
  // CORS só para a origem da web configurada; sem variável, nenhum cabeçalho CORS é enviado.
  if (origemWeb) app.enableCors({ origin: origemWeb, methods: ['GET', 'HEAD'] });
}
