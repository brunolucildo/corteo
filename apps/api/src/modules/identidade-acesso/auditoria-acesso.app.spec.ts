import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import {
  ResolvedorVinculo,
  VerificadorAcesso,
  type Papel,
} from '../../shared/autenticacao/index.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { LeituraAuditoriaAcesso, type RegistroDeAcesso } from './domain/repositorios.js';

// Identificadores FICTÍCIOS.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const REGISTRO: RegistroDeAcesso = {
  id: '55555555-5555-4555-8555-555555555555',
  acao: 'vinculo.criado',
  atorTipo: 'cli',
  atorContaId: null,
  alvoTipo: 'vinculo',
  alvoId: '44444444-4444-4444-8444-444444444444',
  detalhes: { papelNovo: 'administrador' },
  ocorridaEm: new Date('2026-12-22T12:00:00.000Z'),
};

describe('GET /v1/acessos/auditoria (app, sem Docker)', () => {
  let app: INestApplication;
  let papel: Papel = 'administrador';

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({ verificar: async () => ({ contaId: 'conta', sessaoId: 'sessao' }) })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async () => ({ vinculoId: 'ator', barbeariaId: BARBEARIA, papel }),
      })
      .overrideProvider(LeituraAuditoriaAcesso)
      .useValue({ listar: async () => ({ itens: [REGISTRO], total: 1 }) })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const consultar = () =>
    request(app.getHttpServer())
      .get('/v1/acessos/auditoria')
      .set({ Authorization: 'Bearer token-ficticio', 'X-Barbearia': BARBEARIA });

  it('administrador recebe a página, sem cache', async () => {
    papel = 'administrador';

    const r = await consultar();

    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({
      itens: [{ ...REGISTRO, ocorridaEm: '2026-12-22T12:00:00.000Z' }],
      pagina: 1,
      tamanho: 20,
      total: 1,
    });
  });

  it.each(['cliente', 'barbeiro'] as const)('%s recebe 403', async (outro) => {
    papel = outro;

    expect((await consultar()).status).toBe(403);
  });
});
