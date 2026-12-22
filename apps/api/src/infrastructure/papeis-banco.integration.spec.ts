import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAPEL_ADMIN, PAPEL_APP, provisionarPapeis } from '../../scripts/db-papeis.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';

describe('papéis de banco e recurso de RLS (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  let poolApp: pg.Pool;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco({
      // Simula banco criado antes da spec 0002: schema `drizzle` do superusuário.
      preparar: async (superusuario) => {
        await superusuario.query('create schema drizzle');
        await superusuario.query(
          'create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)',
        );
      },
    });
    poolApp = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
  }, 180_000);

  afterAll(async () => {
    await poolApp?.end();
    await ambiente?.parar();
  });

  async function atributos(papel: string) {
    const r = await ambiente.poolAdmin.query(
      `select rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname = $1`,
      [papel],
    );
    return r.rows[0];
  }

  it('cria corteo_app sem poder contornar a RLS nem criar papéis/bancos', async () => {
    expect(await atributos(PAPEL_APP)).toEqual({
      rolcanlogin: true,
      rolsuper: false,
      rolbypassrls: false,
      rolcreaterole: false,
      rolcreatedb: false,
    });
  });

  it('cria corteo_admin com BYPASSRLS, mas sem superusuário', async () => {
    expect(await atributos(PAPEL_ADMIN)).toEqual({
      rolcanlogin: true,
      rolsuper: false,
      rolbypassrls: true,
      rolcreaterole: false,
      rolcreatedb: false,
    });
  });

  it('corteo_app não é membro de corteo_admin e não consegue assumi-lo', async () => {
    const membro = await ambiente.poolAdmin.query(
      `select pg_has_role($1, $2, 'member') as membro`,
      [PAPEL_APP, PAPEL_ADMIN],
    );
    expect(membro.rows[0]).toEqual({ membro: false });
    await expect(poolApp.query(`set role ${PAPEL_ADMIN}`)).rejects.toThrow();
  });

  it('transfere o schema drizzle, a tabela e a sequência ao papel administrativo', async () => {
    const r = await ambiente.poolAdmin.query(`
      select
        (select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'drizzle') as schema,
        (select pg_get_userbyid(relowner) from pg_class where oid = 'drizzle.__drizzle_migrations'::regclass) as tabela,
        (select pg_get_userbyid(relowner) from pg_class where oid = 'drizzle.__drizzle_migrations_id_seq'::regclass) as sequencia`);
    expect(r.rows[0]).toEqual({ schema: PAPEL_ADMIN, tabela: PAPEL_ADMIN, sequencia: PAPEL_ADMIN });
  });

  it('a tabela barbearia é só leitura para a aplicação e recusa código fora do formato', async () => {
    await ambiente.poolAdmin.query(
      `insert into barbearia (nome, codigo_entrada, fuso_horario) values ('Barbearia Fictícia', 'ABCDEFGH', 'America/Sao_Paulo')`,
    );
    const lida = await poolApp.query('select nome from barbearia');
    expect(lida.rows).toEqual([{ nome: 'Barbearia Fictícia' }]);
    await expect(
      poolApp.query(
        `insert into barbearia (nome, codigo_entrada, fuso_horario) values ('x', 'ZZZZZZZZ', 'UTC')`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(poolApp.query(`update barbearia set nome = 'y'`)).rejects.toThrow(
      /permission denied/,
    );

    for (const invalido of [
      'abcdefgh',
      'ABCDEFG0',
      'ABCDEFGO',
      'ABCDEFG1',
      'ABCDEFGI',
      'ABCDEFGL',
      'ABCDEFG',
    ]) {
      await expect(
        ambiente.poolAdmin.query(
          `insert into barbearia (nome, codigo_entrada, fuso_horario) values ('x', $1, 'UTC')`,
          [invalido],
        ),
      ).rejects.toThrow(/check|value too long/i);
    }
  });

  it('a função habilitar_isolamento_por_barbearia ativa e força a RLS, cria a política e concede só DML', async () => {
    await ambiente.poolAdmin.query(`
      create table tabela_fn (id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null references barbearia(id))`);
    await ambiente.poolAdmin.query(`select habilitar_isolamento_por_barbearia('tabela_fn')`);
    // Idempotente: reaplicar recria a política sem falhar.
    await ambiente.poolAdmin.query(`select habilitar_isolamento_por_barbearia('tabela_fn')`);

    const cat = await ambiente.poolAdmin.query(`
      select c.relrowsecurity, c.relforcerowsecurity,
        (select count(*)::int from pg_policies where tablename = 'tabela_fn') as politicas
      from pg_class c where c.oid = 'tabela_fn'::regclass`);
    expect(cat.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true, politicas: 1 });

    const priv = await ambiente.poolAdmin.query(`
      select p as privilegio, has_table_privilege('${PAPEL_APP}', 'tabela_fn', p) as tem
      from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p`);
    const tem = Object.fromEntries(priv.rows.map((l) => [l.privilegio, l.tem]));
    expect(tem).toEqual({
      SELECT: true,
      INSERT: true,
      UPDATE: true,
      DELETE: true,
      TRUNCATE: false,
      REFERENCES: false,
      TRIGGER: false,
    });
  });

  it('a função recusa tabela sem tenant_id uuid NOT NULL e não é executável pela aplicação', async () => {
    await ambiente.poolAdmin.query('create table sem_tenant (id int)');
    await ambiente.poolAdmin.query('create table tenant_nulo (tenant_id uuid)');
    await expect(
      ambiente.poolAdmin.query(`select habilitar_isolamento_por_barbearia('sem_tenant')`),
    ).rejects.toThrow(/tenant_id uuid NOT NULL/);
    await expect(
      ambiente.poolAdmin.query(`select habilitar_isolamento_por_barbearia('tenant_nulo')`),
    ).rejects.toThrow(/tenant_id uuid NOT NULL/);
    await expect(
      poolApp.query(`select habilitar_isolamento_por_barbearia('tabela_fn')`),
    ).rejects.toThrow(/permission denied/);
  });

  // Por último: rotaciona as senhas e invalida as conexões criadas no ambiente.
  it('é idempotente e troca as senhas ao reexecutar', async () => {
    const novaSenhaApp = randomBytes(16).toString('hex');
    const superusuario = new pg.Client({ connectionString: ambiente.urlSuper });
    await superusuario.connect();
    try {
      await provisionarPapeis(superusuario, {
        banco: ambiente.contenedor.getDatabase(),
        senhaApp: novaSenhaApp,
        senhaAdmin: randomBytes(16).toString('hex'),
      });
    } finally {
      await superusuario.end();
    }

    const url = new URL(ambiente.urlApp);
    url.password = novaSenhaApp;
    const cliente = new pg.Client({ connectionString: url.toString() });
    await cliente.connect();
    await cliente.end();
    const antiga = new pg.Client({ connectionString: ambiente.urlApp });
    await expect(antiga.connect()).rejects.toThrow();
    await antiga.end().catch(() => undefined);
  });
});
