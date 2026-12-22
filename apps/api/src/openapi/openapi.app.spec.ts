import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { SondaBanco } from '../infrastructure/sonda-banco.js';
import { configurarApp } from '../shared/configurar-app.js';
import { criarDocumentoOpenApi } from './documento.js';

describe('OpenAPI e CORS (app, sem Docker)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env['WEB_ORIGEM'] = 'http://web.exemplo.test';
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    delete process.env['WEB_ORIGEM'];
    await app.close();
  });

  it('declara 200 (json) e 503 (problem+json com componentes) para /v1/saude', () => {
    const documento = criarDocumentoOpenApi(app);
    const respostas = documento.paths['/v1/saude']?.get?.responses;

    expect(respostas).toBeDefined();
    expect(Object.keys(respostas ?? {}).sort()).toEqual(['200', '503']);
    expect(JSON.stringify(respostas?.['200'])).toContain('RespostaSaudeDto');
    expect(JSON.stringify(respostas?.['503'])).toContain('application/problem+json');
    expect(documento.components?.schemas?.['ProblemaSaudeDto']).toMatchObject({
      required: expect.arrayContaining(['componentes', 'correlationId']),
    });
  });

  it('anuncia apenas a origem da web configurada', async () => {
    const permitida = await request(app.getHttpServer())
      .get('/v1/saude')
      .set('Origin', 'http://web.exemplo.test');
    const outra = await request(app.getHttpServer())
      .get('/v1/saude')
      .set('Origin', 'http://outra.exemplo.test');

    expect(permitida.headers['access-control-allow-origin']).toBe('http://web.exemplo.test');
    // Com origem fixa o cabeçalho sempre aponta para a web configurada; o navegador barra a outra.
    expect(outra.headers['access-control-allow-origin']).not.toBe('http://outra.exemplo.test');
  });
});
