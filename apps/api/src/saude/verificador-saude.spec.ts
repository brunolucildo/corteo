import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { SondaBanco } from '../infrastructure/sonda-banco.js';
import { VerificadorSaude } from './verificador-saude.js';

describe('VerificadorSaude', () => {
  it('informa api e banco ok quando a sonda responde', async () => {
    const sonda: SondaBanco = { verificar: async () => undefined };

    await expect(new VerificadorSaude(sonda).verificar()).resolves.toEqual({
      estado: 'ok',
      componentes: { api: 'ok', banco: 'ok' },
    });
  });

  it('lança 503 com banco indisponível, sem a causa original', async () => {
    const sonda: SondaBanco = {
      verificar: async () => {
        throw new Error('ECONNREFUSED 10.0.0.1:5432');
      },
    };

    const erro = await new VerificadorSaude(sonda).verificar().catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(HttpException);
    const http = erro as HttpException;
    expect(http.getStatus()).toBe(503);
    expect(JSON.stringify(http.getResponse())).not.toContain('10.0.0.1');
    expect(http.getResponse()).toEqual({ componentes: { api: 'ok', banco: 'indisponivel' } });
  });
});
