import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  migrarComoAdmin,
  PASTA_MIGRATIONS,
  subirAmbienteBanco,
  type AmbienteBanco,
} from '../../test/ambiente-banco.js';
import { criarConexaoBanco, type ConexaoBanco } from './banco.js';

const TOTAL_MIGRATIONS = (
  JSON.parse(readFileSync(`${PASTA_MIGRATIONS}/meta/_journal.json`, 'utf8')) as {
    entries: unknown[];
  }
).entries.length;

describe('migrations (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  let conexao: ConexaoBanco;

  beforeAll(async () => {
    // Migrations rodam como corteo_admin (spec 0002): o papel de aplicação não cria objetos, e
    // `CREATE EXTENSION` e as tabelas exigem o papel administrativo, dono do schema `drizzle`.
    ambiente = await subirAmbienteBanco({ migrar: false });
    conexao = criarConexaoBanco(ambiente.urlAdmin);
  }, 120_000);

  afterAll(async () => {
    await conexao?.pool.end();
    await ambiente?.parar();
  });

  async function extensaoPresente(): Promise<boolean> {
    const r = await conexao.banco.execute(
      sql`select count(*)::int as total from pg_extension where extname = 'btree_gist'`,
    );
    return Number((r.rows[0] as { total: number }).total) === 1;
  }

  it('aplica a migration inicial e habilita btree_gist', async () => {
    expect(await extensaoPresente()).toBe(false);

    await migrarComoAdmin(ambiente.urlAdmin);

    expect(await extensaoPresente()).toBe(true);
  });

  it('é idempotente: reaplicar não falha nem duplica', async () => {
    await expect(migrarComoAdmin(ambiente.urlAdmin)).resolves.toBeUndefined();

    expect(await extensaoPresente()).toBe(true);
    const r = await conexao.banco.execute(
      sql`select count(*)::int as total from drizzle.__drizzle_migrations`,
    );
    expect(Number((r.rows[0] as { total: number }).total)).toBe(TOTAL_MIGRATIONS);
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
