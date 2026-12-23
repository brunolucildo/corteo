import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LimiteMemoria } from '../../../test/limite-memoria.js';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { LeituraBarbearia } from '../../nucleo/barbearia/application/portas.js';
import { VerificadorAcesso } from '../../shared/autenticacao/index.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { LimiteRequisicoes } from '../../shared/limite-requisicoes.js';
import { CadastroVinculoCliente } from './domain/repositorios.js';

// Dados FICTÍCIOS.
const CONTA = '33333333-3333-4333-8333-333333333333';
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const CODIGO = 'ABCD2345';

describe('POST /v1/vinculos (app, sem Docker)', () => {
  let app: INestApplication;
  const vinculadas = new Set<string>();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({ verificar: async () => ({ contaId: CONTA, sessaoId: 'sessao-ficticia' }) })
      .overrideProvider(LimiteRequisicoes)
      .useValue(new LimiteMemoria())
      .overrideProvider(LeituraBarbearia)
      .useValue({
        buscarAtivaPorCodigo: async (codigo: string) =>
          codigo === CODIGO
            ? { id: BARBEARIA, nome: 'Barbearia Ficticia', fusoHorario: 'UTC' }
            : undefined,
      })
      .overrideProvider(CadastroVinculoCliente)
      .useValue({
        criar: async ({ barbeariaId }: { barbeariaId: string }) => {
          if (vinculadas.has(barbeariaId)) return undefined;
          vinculadas.add(barbeariaId);
          return { id: 'vinculo-ficticio' };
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

  const entrar = (corpo: object) =>
    request(app.getHttpServer())
      .post('/v1/vinculos')
      .set('Authorization', 'Bearer token-ficticio')
      .send(corpo);

  it('201, depois 409, 404 único e 429 com Retry-After; sem código é 400', async () => {
    expect((await entrar({})).status).toBe(400);

    const criado = await entrar({ codigo: 'abcd2345' });
    expect(criado.status).toBe(201);
    expect(criado.body).toEqual({
      barbeariaId: BARBEARIA,
      barbeariaNome: 'Barbearia Ficticia',
      papel: 'cliente',
    });
    expect(criado.headers['cache-control']).toBe('no-store');

    expect((await entrar({ codigo: CODIGO })).status).toBe(409);
    for (const codigo of ['ZZZZ9999', 'x', 'ABCD234O', '   ']) {
      const r = await entrar({ codigo });
      expect(r.status).toBe(404);
      expect((r.body as { detail: string }).detail).toBe('Barbearia não encontrada.');
    }

    const bloqueado = await entrar({ codigo: CODIGO });
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.headers['retry-after']).toBeDefined();
  });
});
