import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../shared/configurar-app.js';

describe('GET /v1/saude (PostgreSQL real em contêiner próprio)', () => {
  let contenedor: StartedPostgreSqlContainer;
  let app: INestApplication;
  let urlAnterior: string | undefined;

  beforeAll(async () => {
    contenedor = await new PostgreSqlContainer('postgres:18-alpine').start();
    urlAnterior = process.env['DATABASE_URL'];
    process.env['DATABASE_URL'] = contenedor.getConnectionUri();
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    if (urlAnterior === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = urlAnterior;
    await contenedor?.stop().catch(() => undefined);
  });

  it('responde 200 com o banco no ar', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/saude');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ estado: 'ok', componentes: { api: 'ok', banco: 'ok' } });
  });

  it('responde 503 problem+json depois que o banco cai, sem vazar a string de conexão', async () => {
    const uri = contenedor.getConnectionUri();
    await contenedor.stop();

    const inicio = Date.now();
    const resposta = await request(app.getHttpServer()).get('/v1/saude');

    expect(Date.now() - inicio).toBeLessThan(5000);
    expect(resposta.status).toBe(503);
    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.body).toMatchObject({
      status: 503,
      componentes: { api: 'ok', banco: 'indisponivel' },
    });
    expect(resposta.text).not.toContain(uri);
    expect(resposta.text).not.toContain('postgres://');
  });
});
