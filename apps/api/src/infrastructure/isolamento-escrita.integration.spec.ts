import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { auditarCatalogo } from '../../test/verificar-catalogo.js';
import { ExecutorTransacionalPostgres } from './executor-transacional-postgres.js';

const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const TABELA = 'teste_escrita';
/** Código SQLSTATE `insufficient_privilege`: permissão negada, "must be owner" e violação de RLS. */
const PRIVILEGIO_INSUFICIENTE = '42501';

function codigoPg(erro: unknown): string | undefined {
  const bruto = erro as { code?: string; cause?: { code?: string } };
  return bruto.cause?.code ?? bruto.code;
}

describe('Escrita cruzada e tentativas de contornar a RLS (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;

  async function valoresDoBanco(): Promise<string[]> {
    // Visão administrativa (BYPASSRLS) apenas para conferir o estado real das tabelas.
    const r = await ambiente.poolAdmin.query<{ tenant_id: string; valor: string }>(
      `select tenant_id, valor from ${TABELA} order by valor`,
    );
    return r.rows.map((l) => `${l.tenant_id === BARBEARIA_A ? 'A' : 'B'}:${l.valor}`);
  }

  async function negado(promessa: Promise<unknown>): Promise<void> {
    const erro = await promessa.then(
      () => undefined,
      (e: unknown) => e ?? new Error('falha sem detalhe'),
    );
    expect(erro, 'a operação deveria ter sido recusada').toBeDefined();
    expect(codigoPg(erro)).toBe(PRIVILEGIO_INSUFICIENTE);
  }

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    const admin = ambiente.poolAdmin;
    await admin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    await admin.query(`
      create table ${TABELA} (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null references barbearia(id),
        valor text not null)`);
    await admin.query(`create index ${TABELA}_tenant_id_idx on ${TABELA} (tenant_id)`);
    await admin.query(`select habilitar_isolamento_por_barbearia('${TABELA}')`);
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 1 });
    executor = new ExecutorTransacionalPostgres(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  async function restaurar(): Promise<void> {
    await ambiente.poolAdmin.query(`delete from ${TABELA}`);
    await ambiente.poolAdmin.query(
      `insert into ${TABELA} (tenant_id, valor) values ($1, 'a1'), ($1, 'a2'), ($2, 'b1')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
  }

  describe('escrita, atualização e exclusão cruzadas', () => {
    it('INSERT com tenant_id de outra barbearia é recusado e nada é gravado', async () => {
      await restaurar();
      await negado(
        executor.comBarbearia(BARBEARIA_A, (tx) =>
          tx.execute(
            sql`insert into ${sql.identifier(TABELA)} (tenant_id, valor) values (${BARBEARIA_B}::uuid, 'intruso')`,
          ),
        ),
      );
      expect(await valoresDoBanco()).toEqual(['A:a1', 'A:a2', 'B:b1']);
    });

    it('INSERT sem barbearia definida é recusado', async () => {
      await restaurar();
      await negado(
        executor.semBarbearia((tx) =>
          tx.execute(
            sql`insert into ${sql.identifier(TABELA)} (tenant_id, valor) values (${BARBEARIA_A}::uuid, 'sem-tenant')`,
          ),
        ),
      );
      expect(await valoresDoBanco()).toEqual(['A:a1', 'A:a2', 'B:b1']);
    });

    it('INSERT na própria barbearia funciona (controle positivo)', async () => {
      await restaurar();
      await executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.execute(
          sql`insert into ${sql.identifier(TABELA)} (tenant_id, valor) values (${BARBEARIA_A}::uuid, 'a3')`,
        ),
      );
      expect(await valoresDoBanco()).toEqual(['A:a1', 'A:a2', 'A:a3', 'B:b1']);
    });

    it('UPDATE trocando o tenant_id de uma linha própria para outra barbearia é recusado', async () => {
      await restaurar();
      await negado(
        executor.comBarbearia(BARBEARIA_A, (tx) =>
          tx.execute(
            sql`update ${sql.identifier(TABELA)} set tenant_id = ${BARBEARIA_B}::uuid where valor = 'a1'`,
          ),
        ),
      );
      expect(await valoresDoBanco()).toEqual(['A:a1', 'A:a2', 'B:b1']);
    });

    it('UPDATE de linhas de outra barbearia não afeta nenhuma linha', async () => {
      await restaurar();
      const r = await executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.execute(sql`update ${sql.identifier(TABELA)} set valor = 'alterado' where valor = 'b1'`),
      );
      expect(r.rowCount).toBe(0);
      expect(await valoresDoBanco()).toEqual(['A:a1', 'A:a2', 'B:b1']);
    });

    it('DELETE de linhas de outra barbearia não afeta nenhuma linha', async () => {
      await restaurar();
      const r = await executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.execute(sql`delete from ${sql.identifier(TABELA)} where valor = 'b1'`),
      );
      expect(r.rowCount).toBe(0);
      expect(await valoresDoBanco()).toEqual(['A:a1', 'A:a2', 'B:b1']);
    });

    it('DELETE sem filtro remove só as linhas da própria barbearia', async () => {
      await restaurar();
      await executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.execute(sql`delete from ${sql.identifier(TABELA)}`),
      );
      expect(await valoresDoBanco()).toEqual(['B:b1']);
    });

    it('a aplicação não altera a tabela barbearia (só SELECT)', async () => {
      for (const comando of [
        `insert into barbearia (nome, codigo_entrada, fuso_horario) values ('x', 'CCCCCCCC', 'UTC')`,
        `update barbearia set nome = 'x'`,
        `delete from barbearia`,
      ]) {
        await negado(executor.semBarbearia((tx) => tx.execute(sql.raw(comando))));
      }
    });
  });

  describe('tentativas de contornar a RLS com o papel da aplicação', () => {
    const tentativas: Array<[string, string]> = [
      [
        'ALTER TABLE ... DISABLE ROW LEVEL SECURITY',
        `alter table ${TABELA} disable row level security`,
      ],
      [
        'ALTER TABLE ... NO FORCE ROW LEVEL SECURITY',
        `alter table ${TABELA} no force row level security`,
      ],
      ['DROP POLICY', `drop policy isolamento_por_barbearia on ${TABELA}`],
      ['SET ROLE corteo_admin', 'set role corteo_admin'],
      ['TRUNCATE', `truncate ${TABELA}`],
      ['ALTER ROLE ... BYPASSRLS', 'alter role corteo_app bypassrls'],
      ['DROP TABLE', `drop table ${TABELA}`],
    ];

    for (const [nome, comando] of tentativas) {
      it(`${nome} é negado e a RLS segue valendo`, async () => {
        await restaurar();
        await negado(pool.query(comando));
        const dentro = await executor.comBarbearia(BARBEARIA_A, (tx) =>
          tx.execute(sql`select valor from ${sql.identifier(TABELA)} order by valor`),
        );
        expect(dentro.rows).toEqual([{ valor: 'a1' }, { valor: 'a2' }]);
        const sem = await executor.semBarbearia((tx) =>
          tx.execute(sql`select valor from ${sql.identifier(TABELA)}`),
        );
        expect(sem.rows).toEqual([]);
      });
    }

    it('GRANT TRUNCATE a si mesma não concede nada (sem grant option): TRUNCATE segue negado', async () => {
      await pool.query(`grant truncate on ${TABELA} to corteo_app`).catch(() => undefined);
      await negado(pool.query(`truncate ${TABELA}`));
    });

    it('SET row_security = off faz a leitura falhar em vez de ignorar a política', async () => {
      const cliente = await pool.connect();
      try {
        await cliente.query('set row_security = off');
        await expect(cliente.query(`select * from ${TABELA}`)).rejects.toThrow(
          /row-level security/,
        );
      } finally {
        cliente.release(new Error('descartar'));
      }
    });
  });

  describe('catálogo', () => {
    it('toda tabela de public com tenant_id tem ENABLE, FORCE e política; as demais estão na lista explícita', async () => {
      expect(await auditarCatalogo(ambiente.poolAdmin)).toEqual([]);
    });

    it('detecta tabela com tenant_id sem RLS, sem FORCE ou sem política, e tabela fora da lista', async () => {
      const admin = ambiente.poolAdmin;
      const colunas = 'id uuid primary key, tenant_id uuid not null';
      await admin.query(`create table t_sem_rls (${colunas})`);
      await admin.query(`create table t_sem_force (${colunas})`);
      await admin.query(`alter table t_sem_force enable row level security`);
      await admin.query(`create table t_sem_politica (${colunas})`);
      await admin.query(`alter table t_sem_politica enable row level security`);
      await admin.query(`alter table t_sem_politica force row level security`);
      await admin.query(`create table t_sem_tenant (id uuid primary key)`);
      try {
        const problemas = await auditarCatalogo(admin);
        expect(problemas).toEqual(
          expect.arrayContaining([
            { tabela: 't_sem_rls', problema: 'RLS não habilitada' },
            { tabela: 't_sem_force', problema: 'RLS não forçada (FORCE)' },
            { tabela: 't_sem_politica', problema: 'sem política' },
            { tabela: 't_sem_tenant', problema: 'sem tenant_id e fora da lista explícita' },
          ]),
        );
      } finally {
        await admin.query('drop table t_sem_rls, t_sem_force, t_sem_politica, t_sem_tenant');
      }
      expect(await auditarCatalogo(admin)).toEqual([]);
    });
    it('detecta política extra permissiva USING (true), política padrão adulterada e view sem security_invoker', async () => {
      const admin = ambiente.poolAdmin;
      await admin.query('create table t_extra (id uuid primary key, tenant_id uuid not null)');
      await admin.query(`select habilitar_isolamento_por_barbearia('t_extra')`);
      await admin.query('create table t_fraca (id uuid primary key, tenant_id uuid not null)');
      await admin.query(`select habilitar_isolamento_por_barbearia('t_fraca')`);
      await admin.query('create view v_aberta as select * from t_extra');
      await admin.query(
        'create view v_segura with (security_invoker = true) as select * from t_extra',
      );
      try {
        expect(await auditarCatalogo(admin)).toEqual([
          { tabela: 'v_aberta', problema: 'view sem security_invoker (ignora a RLS)' },
        ]);
        await admin.query('create policy aberta on t_extra for select to corteo_app using (true)');
        await admin.query('drop policy isolamento_por_barbearia on t_fraca');
        await admin.query(
          `create policy isolamento_por_barbearia on t_fraca for select to corteo_app using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)`,
        );
        const problemas = await auditarCatalogo(admin);
        expect(problemas).toEqual(
          expect.arrayContaining([
            { tabela: 't_extra', problema: 'política extra não permitida: aberta' },
            {
              tabela: 't_fraca',
              problema:
                'política isolamento_por_barbearia fora do padrão (permissiva, ALL, só corteo_app, USING e WITH CHECK)',
            },
          ]),
        );
      } finally {
        await admin.query('drop view v_aberta, v_segura');
        await admin.query('drop table t_extra, t_fraca');
      }
      expect(await auditarCatalogo(admin)).toEqual([]);
    });
  });
});
