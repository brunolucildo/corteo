import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { SondaBanco } from '../infrastructure/sonda-banco.js';
import { configurarApp } from '../shared/configurar-app.js';

// Sem Docker: a sonda do banco é trocada por um dublê controlável.
let bancoDisponivel = true;

describe('GET /v1/saude (app, sem Docker)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({
        verificar: async (): Promise<void> => {
          if (!bancoDisponivel) throw new Error('postgres://usuario:segredo@host:5432/db');
        },
      })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('responde 200 com api e banco ok', async () => {
    bancoDisponivel = true;
    const resposta = await request(app.getHttpServer()).get('/v1/saude');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ estado: 'ok', componentes: { api: 'ok', banco: 'ok' } });
  });

  it('responde 503 problem+json com banco indisponível, sem vazar detalhe interno', async () => {
    bancoDisponivel = false;
    const resposta = await request(app.getHttpServer()).get('/v1/saude');

    expect(resposta.status).toBe(503);
    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.body).toMatchObject({
      status: 503,
      instance: '/v1/saude',
      componentes: { api: 'ok', banco: 'indisponivel' },
    });
    expect(resposta.text).not.toContain('postgres://');
    expect(resposta.text).not.toContain('segredo');
  });

  it('não expõe a rota sem o prefixo /v1', async () => {
    const resposta = await request(app.getHttpServer()).get('/saude');

    expect(resposta.status).toBe(404);
  });
});
