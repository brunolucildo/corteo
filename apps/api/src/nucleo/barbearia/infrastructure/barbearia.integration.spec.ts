import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { ConsultarBarbeariaPorCodigo } from '../application/consultar-barbearia-por-codigo.js';
import { CriarBarbearia } from '../application/criar-barbearia.js';
import { BarbeariaNaoEncontradaError, CodigoEntradaDuplicadoError } from '../application/erros.js';
import { LeituraBarbeariaPostgres } from './leitura-barbearia-postgres.js';
import { RepositorioBarbeariaAdmin } from './repositorio-barbearia-admin.js';

describe('Barbearia: persistência e consulta por código (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let poolApp: pg.Pool;
  let criar: CriarBarbearia;
  let consultar: ConsultarBarbeariaPorCodigo;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    criar = new CriarBarbearia(new RepositorioBarbeariaAdmin(drizzle(ambiente.poolAdmin)));
    poolApp = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
    consultar = new ConsultarBarbeariaPorCodigo(
      new LeituraBarbeariaPostgres(new ExecutorTransacionalPostgres(poolApp)),
    );
  }, 180_000);

  afterAll(async () => {
    await poolApp?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('cria barbearia ativa e a consulta pelo código devolve id, nome e fuso', async () => {
    const criada = await criar.executar({
      nome: 'Barbearia Fictícia',
      fusoHorario: 'America/Sao_Paulo',
    });
    expect(criada.codigoEntrada).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    const achada = await consultar.executar(criada.codigoEntrada);
    expect(achada).toEqual({
      id: criada.id,
      nome: 'Barbearia Fictícia',
      fusoHorario: 'America/Sao_Paulo',
    });
    expect((await consultar.executar(criada.codigoEntrada.toLowerCase())).id).toBe(criada.id);
  });

  it('segundo cadastro com o mesmo código é recusado e nada novo é gravado', async () => {
    await criar.executar({ nome: 'Primeira', fusoHorario: 'UTC', codigoEntrada: 'DUPA2345' });
    await expect(
      criar.executar({ nome: 'Segunda', fusoHorario: 'UTC', codigoEntrada: 'DUPA2345' }),
    ).rejects.toBeInstanceOf(CodigoEntradaDuplicadoError);
    const r = await ambiente.poolAdmin.query(
      `select nome from barbearia where codigo_entrada = 'DUPA2345'`,
    );
    expect(r.rows).toEqual([{ nome: 'Primeira' }]);
  });

  it('inativa e inexistente são indistinguíveis ("não encontrada")', async () => {
    await criar.executar({ nome: 'Desativada', fusoHorario: 'UTC', codigoEntrada: 'DESA2345' });
    await ambiente.poolAdmin.query(
      `update barbearia set ativa = false where codigo_entrada = 'DESA2345'`,
    );
    const erroInativa = await consultar.executar('DESA2345').catch((e: unknown) => e);
    const erroInexistente = await consultar.executar('NAEE2345').catch((e: unknown) => e);
    expect(erroInativa).toBeInstanceOf(BarbeariaNaoEncontradaError);
    expect(erroInexistente).toBeInstanceOf(BarbeariaNaoEncontradaError);
    expect((erroInativa as Error).message).toBe((erroInexistente as Error).message);
  });

  it('o papel da aplicação só lê a tabela barbearia (não insere nem altera)', async () => {
    await expect(
      poolApp.query(
        `insert into barbearia (nome, codigo_entrada, fuso_horario) values ('x', 'HACK2345', 'UTC')`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(poolApp.query(`update barbearia set ativa = false`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it('o banco recusa código fora do formato mesmo que o domínio seja contornado', async () => {
    await expect(
      ambiente.poolAdmin.query(
        `insert into barbearia (nome, codigo_entrada, fuso_horario) values ('x', 'ABCD2340', 'UTC')`,
      ),
    ).rejects.toThrow(/barbearia_codigo_entrada_formato/);
  });
});
