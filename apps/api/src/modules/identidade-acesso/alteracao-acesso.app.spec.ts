import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { AlteracaoAcesso, type ResultadoAlteracaoAcesso } from './domain/repositorios.js';

// Identificadores FICTÍCIOS.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const ALVO = '44444444-4444-4444-8444-444444444444';

describe('PATCH /v1/acessos/:id (app, sem Docker)', () => {
  let app: INestApplication;
  let resultado: ResultadoAlteracaoAcesso;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({ verificar: async () => ({ contaId: 'conta', sessaoId: 'sessao' }) })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async () => ({
          vinculoId: 'ator',
          barbeariaId: BARBEARIA,
          papel: 'administrador',
        }),
      })
      .overrideProvider(AlteracaoAcesso)
      .useValue({ alterar: async () => resultado })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const alterar = (corpo: object) =>
    request(app.getHttpServer())
      .patch(`/v1/acessos/${ALVO}`)
      .set({ Authorization: 'Bearer token-ficticio', 'X-Barbearia': BARBEARIA })
      .send(corpo);

  it.each([{}, { ativo: 'false' }, { ativo: null }, { papel: 'dono' }])(
    'corpo %o é 400',
    async (corpo) => {
      expect((await alterar(corpo)).status).toBe(400);
    },
  );

  it.each([
    ['ator_sem_permissao', 403],
    ['alvo_inexistente', 404],
    ['ultimo_administrador', 409],
  ] as const)('%s é %i', async (tipo, status) => {
    resultado = { tipo };
    expect((await alterar({ ativo: false })).status).toBe(status);
  });

  it('sucesso responde o acesso, sem cache', async () => {
    resultado = {
      tipo: 'sem_mudanca',
      acesso: {
        id: ALVO,
        nome: 'Pessoa Ficticia',
        papel: 'barbeiro',
        ativo: false,
        criadoEm: new Date('2026-12-22T12:00:00.000Z'),
      },
    };

    const r = await alterar({ ativo: false });

    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({
      id: ALVO,
      nome: 'Pessoa Ficticia',
      papel: 'barbeiro',
      ativo: false,
      criadoEm: '2026-12-22T12:00:00.000Z',
    });
  });
});
