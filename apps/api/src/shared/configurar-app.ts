import type { INestApplication } from '@nestjs/common';
import { CABECALHO_BARBEARIA } from './autenticacao/guarda-barbearia.js';
import { lerTrustProxy } from './configuracao.js';
import { middlewareCorrelacao } from './correlacao.js';
import { FiltroProblema } from './filtro-problema.js';
import { LoggerJson } from './logger-json.js';
import { criarMiddlewareLogRequisicao } from './log-requisicao.js';

export const PREFIXO_GLOBAL = 'v1';

export function configurarApp(app: INestApplication): void {
  const logger = new LoggerJson();
  // `trust proxy` desligado por padrão: sem proxy confiável, `X-Forwarded-For` é forjável e
  // permitiria escapar do limite por IP. Ligue só atrás de proxy conhecido (`TRUST_PROXY`).
  const express = app.getHttpAdapter().getInstance() as { set(nome: string, valor: unknown): void };
  express.set('trust proxy', lerTrustProxy(process.env));
  app.use(middlewareCorrelacao);
  app.use(criarMiddlewareLogRequisicao(logger));
  app.useGlobalFilters(new FiltroProblema(logger));
  app.setGlobalPrefix(PREFIXO_GLOBAL);
  const origemWeb = process.env['WEB_ORIGEM']?.trim();
  // CORS só para a origem da web configurada (com credenciais, por causa do cookie de refresh);
  // sem variável, nenhum cabeçalho CORS é enviado.
  if (origemWeb) {
    app.enableCors({
      // Função (e não string fixa): origem diferente da web não recebe nenhum cabeçalho CORS.
      origin: (
        origem: string | undefined,
        resposta: (erro: Error | null, permitir?: boolean) => void,
      ) => resposta(null, origem === origemWeb),
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Correlation-Id',
        'X-Corteo-Requisicao',
        CABECALHO_BARBEARIA,
        'Idempotency-Key',
      ],
      exposedHeaders: ['X-Correlation-Id', 'Retry-After'],
    });
  }
}
