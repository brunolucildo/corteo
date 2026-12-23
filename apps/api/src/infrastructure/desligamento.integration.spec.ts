import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../shared/configurar-app.js';
import { TrabalhoSegundoPlano } from '../shared/trabalho-segundo-plano.js';
import { SondaBanco } from './sonda-banco.js';

describe('desligamento ordenado (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  let urlAnterior: string | undefined;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    urlAnterior = process.env['DATABASE_URL'];
    process.env['DATABASE_URL'] = ambiente.urlApp;
  }, 120_000);

  afterAll(async () => {
    if (urlAnterior === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = urlAnterior;
    await ambiente?.parar();
  });

  it('termina a tarefa em segundo plano que usa o banco antes de fechar o pool', async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    const trabalho = app.get(TrabalhoSegundoPlano);
    const sonda = app.get(SondaBanco);

    let concluiu = false;
    let erro: unknown;
    trabalho.disparar('tarefa_de_teste', 'corr-desligamento', async () => {
      await new Promise((resolver) => setTimeout(resolver, 300));
      try {
        await sonda.verificar();
        concluiu = true;
      } catch (e) {
        erro = e;
        throw e;
      }
    });

    await app.close();

    expect(erro).toBeUndefined();
    expect(concluiu).toBe(true);
  });
});
