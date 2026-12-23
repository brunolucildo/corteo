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
import { BancoIndisponivelError } from './executor-transacional.js';
import { LimiteExcedidoException } from './limite-requisicoes.js';
import { LoggerJson } from './logger-json.js';
import { errosPorCampo, type ErroCampo } from './requisicao-invalida.js';

export const TIPO_CONTEUDO_PROBLEMA = 'application/problem+json';

export interface Problema {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  correlationId: string;
  componentes?: Record<string, string>;
  erros?: ErroCampo[];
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

const DETALHE_INDISPONIVEL = 'Serviço indisponível.';

/**
 * Erros do analisador de corpo (body-parser) não são `HttpException`. O texto original cita um
 * trecho do corpo (que pode ter senha), então só o tipo e o status são usados.
 */
function erroDeCorpo(excecao: unknown): { status: number; detail: string } | undefined {
  if (typeof excecao !== 'object' || excecao === null) return undefined;
  const { type } = excecao as { type?: unknown };
  if (type === 'entity.parse.failed') {
    return { status: 400, detail: 'Corpo da requisição inválido.' };
  }
  if (type === 'entity.too.large') {
    return { status: 413, detail: 'Corpo da requisição grande demais.' };
  }
  if (type === 'encoding.unsupported' || type === 'charset.unsupported') {
    return { status: 415, detail: 'Codificação do corpo não suportada.' };
  }
  return undefined;
}

export function montarProblema(
  excecao: unknown,
  instance: string,
  correlationId: string,
): Problema {
  if (excecao instanceof BancoIndisponivelError) {
    return {
      type: 'about:blank',
      title: STATUS_CODES[503] ?? 'Service Unavailable',
      status: 503,
      detail: DETALHE_INDISPONIVEL,
      instance,
      correlationId,
    };
  }

  // O Nest embrulha o erro do body-parser numa BadRequestException (o original fica em `cause`).
  const corpo =
    erroDeCorpo(excecao) ??
    (excecao instanceof HttpException ? erroDeCorpo(excecao.cause) : undefined);
  if (corpo) {
    return {
      type: 'about:blank',
      title: STATUS_CODES[corpo.status] ?? 'Erro',
      status: corpo.status,
      detail: corpo.detail,
      instance,
      correlationId,
    };
  }

  if (excecao instanceof HttpException && excecao.getStatus() < 500) {
    const status = excecao.getStatus();
    const resposta = excecao.getResponse();
    const erros = errosPorCampo(excecao);
    return {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Erro',
      status,
      detail: extrairDetalhe(resposta, excecao.message),
      instance,
      correlationId,
      ...(erros ? { erros } : {}),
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
        status === HttpStatus.SERVICE_UNAVAILABLE ? DETALHE_INDISPONIVEL : DETALHE_ERRO_INTERNO,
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

    // 429: o mesmo `Retry-After` para qualquer chave (conta existente ou não).
    if (excecao instanceof LimiteExcedidoException) {
      res.setHeader('Retry-After', String(excecao.retentarEmSegundos));
    }
    res.status(problema.status).type(TIPO_CONTEUDO_PROBLEMA).send(JSON.stringify(problema));
  }
}
