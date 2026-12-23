import { BadRequestException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { montarProblema } from './filtro-problema.js';

const ID = '11111111-2222-3333-4444-555555555555';

describe('montarProblema', () => {
  it('mapeia 404 com os membros obrigatórios', () => {
    const p = montarProblema(new NotFoundException('Recurso não encontrado'), '/v1/x', ID);
    expect(p).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Recurso não encontrado',
      instance: '/v1/x',
      correlationId: ID,
    });
  });

  it('junta mensagens de validação em 400', () => {
    const p = montarProblema(
      new BadRequestException({ message: ['a inválido', 'b inválido'] }),
      '/v1/x',
      ID,
    );
    expect(p.status).toBe(400);
    expect(p.detail).toBe('a inválido; b inválido');
  });

  it('inclui componentes no 503', () => {
    const excecao = new HttpException(
      { componentes: { api: 'ok', banco: 'indisponivel' } },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
    const p = montarProblema(excecao, '/v1/saude', ID);
    expect(p.status).toBe(503);
    expect(p.componentes).toEqual({ api: 'ok', banco: 'indisponivel' });
  });

  it('não vaza detalhes internos em erro 500', () => {
    const p = montarProblema(new Error('senha do banco: segredo-interno'), '/v1/x', ID);
    expect(p.status).toBe(500);
    expect(JSON.stringify(p)).not.toContain('segredo-interno');
    expect(p.componentes).toBeUndefined();
  });

  it('não vaza mensagem de HttpException 5xx genérica', () => {
    const p = montarProblema(new HttpException('detalhe interno', 500), '/v1/x', ID);
    expect(JSON.stringify(p)).not.toContain('detalhe interno');
  });
});
