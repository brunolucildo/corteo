import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarConexaoBanco, type ConexaoBanco } from './banco.js';

const PASTA_MIGRATIONS = fileURLToPath(new URL('../../drizzle', import.meta.url));

describe('migrations (PostgreSQL real em contêiner próprio)', () => {
  let contenedor: StartedPostgreSqlContainer;
  let conexao: ConexaoBanco;

  beforeAll(async () => {
    contenedor = await new PostgreSqlContainer('postgres:18-alpine').start();
    conexao = criarConexaoBanco(contenedor.getConnectionUri());
  }, 120_000);

  afterAll(async () => {
    await conexao?.pool.end();
    await contenedor?.stop();
  });

  async function extensaoPresente(): Promise<boolean> {
    const r = await conexao.banco.execute(
      sql`select count(*)::int as total from pg_extension where extname = 'btree_gist'`,
    );
    return Number((r.rows[0] as { total: number }).total) === 1;
  }

  it('aplica a migration inicial e habilita btree_gist', async () => {
    expect(await extensaoPresente()).toBe(false);

    await migrate(conexao.banco, { migrationsFolder: PASTA_MIGRATIONS });

    expect(await extensaoPresente()).toBe(true);
  });

  it('é idempotente: reaplicar não falha nem duplica', async () => {
    await expect(
      migrate(conexao.banco, { migrationsFolder: PASTA_MIGRATIONS }),
    ).resolves.toBeUndefined();

    expect(await extensaoPresente()).toBe(true);
    const r = await conexao.banco.execute(
      sql`select count(*)::int as total from drizzle.__drizzle_migrations`,
    );
    expect(Number((r.rows[0] as { total: number }).total)).toBe(1);
  });

  it('a extensão permite a restrição de exclusão da agenda (ADR 0009)', async () => {
    await conexao.banco.execute(sql`
      create temporary table teste_agenda (
        profissional int not null,
        periodo tstzrange not null,
        exclude using gist (profissional with =, periodo with &&)
      )`);
    await conexao.banco.execute(
      sql`insert into teste_agenda values (1, tstzrange('2030-01-01 10:00+00', '2030-01-01 11:00+00'))`,
    );
    await expect(
      conexao.banco.execute(
        sql`insert into teste_agenda values (1, tstzrange('2030-01-01 10:30+00', '2030-01-01 11:30+00'))`,
      ),
    ).rejects.toThrow();
  });
});
