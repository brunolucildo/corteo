import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { VerificadorAcesso } from '../../shared/autenticacao/index.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { LeituraVinculosProprios, type VinculoProprio } from './domain/repositorios.js';

// Dados FICTÍCIOS.
const CONTA = '33333333-3333-4333-8333-333333333333';
const VINCULO: VinculoProprio = {
  barbeariaId: '11111111-1111-4111-8111-111111111111',
  barbeariaNome: 'Barbearia Ficticia',
  papel: 'cliente',
};

describe('GET /v1/vinculos (app, sem Docker)', () => {
  let app: INestApplication;
  const consultadas: string[] = [];

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({ verificar: async () => ({ contaId: CONTA, sessaoId: 'sessao-ficticia' }) })
      .overrideProvider(LeituraVinculosProprios)
      .useValue({
        listarAtivos: async (contaId: string): Promise<VinculoProprio[]> => {
          consultadas.push(contaId);
          return [VINCULO];
        },
      })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('sem X-Barbearia responde os vínculos da conta do token, sem cache', async () => {
    const r = await request(app.getHttpServer())
      .get('/v1/vinculos')
      .set('Authorization', 'Bearer token-ficticio');

    expect(r.status).toBe(200);
    expect(r.body).toEqual({ itens: [VINCULO] });
    expect(r.headers['cache-control']).toBe('no-store');
    expect(consultadas).toEqual([CONTA]);
  });

  it('sem token é 401 e nada é consultado', async () => {
    consultadas.length = 0;

    const r = await request(app.getHttpServer()).get('/v1/vinculos');

    expect(r.status).toBe(401);
    expect(consultadas).toEqual([]);
  });
});
