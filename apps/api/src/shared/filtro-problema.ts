import { STATUS_CODES } from 'node:http';
import {
  Catch,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { caminhoSemQuery } from './caminho.js';
import { obterIdCorrelacao, type RequisicaoCorrelacionada } from './correlacao.js';
import { LoggerJson } from './logger-json.js';

export const TIPO_CONTEUDO_PROBLEMA = 'application/problem+json';

export interface Problema {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  correlationId: string;
  componentes?: Record<string, string>;
}

const DETALHE_ERRO_INTERNO = 'Erro interno. Informe o identificador de correlação ao suporte.';

function extrairDetalhe(resposta: string | object, padrao: string): string {
  const detalhe = extrairDetalheBruto(resposta, padrao);
  // O roteador do Nest ecoa método e URL completa (com query) em "Cannot GET /x?y".
  return /^Cannot [A-Z]+ /.test(detalhe) ? 'Rota não encontrada.' : detalhe;
}

function extrairDetalheBruto(resposta: string | object, padrao: string): string {
  if (typeof resposta === 'string') return resposta;
  const mensagem = (resposta as { message?: unknown }).message;
  if (typeof mensagem === 'string') return mensagem;
  if (Array.isArray(mensagem) && mensagem.every((m) => typeof m === 'string')) {
    return mensagem.join('; ');
  }
  return padrao;
}

function extrairComponentes(resposta: string | object): Record<string, string> | undefined {
  if (typeof resposta === 'string') return undefined;
  const bruto = (resposta as { componentes?: unknown }).componentes;
  if (typeof bruto !== 'object' || bruto === null) return undefined;
  const saida: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(bruto)) {
    if (typeof valor === 'string') saida[chave] = valor;
  }
  return saida;
}

export function montarProblema(
  excecao: unknown,
  instance: string,
  correlationId: string,
): Problema {
  if (excecao instanceof HttpException && excecao.getStatus() < 500) {
    const status = excecao.getStatus();
    const resposta = excecao.getResponse();
    return {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Erro',
      status,
      detail: extrairDetalhe(resposta, excecao.message),
      instance,
      correlationId,
    };
  }

  if (excecao instanceof HttpException) {
    const status = excecao.getStatus();
    const componentes =
      status === HttpStatus.SERVICE_UNAVAILABLE
        ? extrairComponentes(excecao.getResponse())
        : undefined;
    return {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Erro',
      status,
      detail:
        status === HttpStatus.SERVICE_UNAVAILABLE ? 'Serviço indisponível.' : DETALHE_ERRO_INTERNO,
      instance,
      correlationId,
      ...(componentes ? { componentes } : {}),
    };
  }

  return {
    type: 'about:blank',
    title: STATUS_CODES[500] ?? 'Internal Server Error',
    status: 500,
    detail: DETALHE_ERRO_INTERNO,
    instance,
    correlationId,
  };
}

@Catch()
export class FiltroProblema implements ExceptionFilter {
  constructor(private readonly logger: LoggerJson = new LoggerJson()) {}

  catch(excecao: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<RequisicaoCorrelacionada>();
    const res = http.getResponse<Response>();
    const correlationId = obterIdCorrelacao(req);
    const problema = montarProblema(excecao, caminhoSemQuery(req.originalUrl), correlationId);

    if (problema.status >= 500) {
      // Só o nome do erro: mensagem e stack podem conter dados internos ou pessoais.
      this.logger.error('erro_nao_tratado', {
        status: problema.status,
        tipoErro: excecao instanceof Error ? excecao.name : 'desconhecido',
        correlationId,
      });
    }

    res.status(problema.status).type(TIPO_CONTEUDO_PROBLEMA).send(JSON.stringify(problema));
  }
}
