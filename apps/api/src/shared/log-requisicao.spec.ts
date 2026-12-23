import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { RequisicaoCorrelacionada } from './correlacao.js';
import { criarMiddlewareLogRequisicao } from './log-requisicao.js';
import type { LoggerJson } from './logger-json.js';

function registrar() {
  const info = vi.fn();
  const res = Object.assign(new EventEmitter(), { statusCode: 200 });
  const req = { method: 'GET', originalUrl: '/v1/eventos?x=1', headers: {} };
  criarMiddlewareLogRequisicao({ info } as unknown as LoggerJson)(
    req as unknown as RequisicaoCorrelacionada,
    res as unknown as Response,
    () => undefined,
  );
  return { info, res };
}

describe('log de requisição', () => {
  it('resposta concluída: uma linha só, sem "abortada"', () => {
    const { info, res } = registrar();
    res.emit('finish');
    res.emit('close');
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]![1]).not.toHaveProperty('abortada');
  });

  it('close sem finish (o cliente foi embora): registra abortada: true', () => {
    const { info, res } = registrar();
    res.emit('close');
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]![1]).toMatchObject({ caminho: '/v1/eventos', abortada: true });
  });
});
