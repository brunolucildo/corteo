import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { ExecutorTransacionalPostgres } from './executor-transacional-postgres.js';

const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const TABELA = 'teste_concorrencia';

const pausa = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

describe('Concorrência do ExecutorTransacional (pool pequeno, PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  const pools: pg.Pool[] = [];

  function novoPool(max: number): pg.Pool {
    const pool = new pg.Pool({ connectionString: ambiente.urlApp, max });
    pools.push(pool);
    return pool;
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
    await admin.query(
      `insert into ${TABELA} (tenant_id, valor) values ($1, 'a1'), ($1, 'a2'), ($2, 'b1'), ($2, 'b2'), ($2, 'b3')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
  }, 180_000);

  afterAll(async () => {
    await Promise.all(pools.map((p) => p.end().catch(() => undefined)));
    await ambiente?.parar();
  });

  async function configuracaoDaConexao(pool: pg.Pool): Promise<string | null> {
    const r = await pool.query<{ valor: string | null }>(
      `select current_setting('app.tenant_id', true) as valor`,
    );
    return r.rows[0]?.valor ?? null;
  }

  it('~50 transações intercaladas de dois tenants em pool de 2 conexões: cada uma vê só o seu', async () => {
    const pool = novoPool(2);
    const executor = new ExecutorTransacionalPostgres(pool);
    const esperado = {
      [BARBEARIA_A]: ['a1', 'a2'],
      [BARBEARIA_B]: ['b1', 'b2', 'b3'],
    } as const;

    const tarefas = Array.from({ length: 50 }, (_, i) => {
      const barbearia = i % 2 === 0 ? BARBEARIA_A : BARBEARIA_B;
      const reverter = i % 5 === 0;
      return executor
        .comBarbearia(barbearia, async (tx) => {
          const antes = await tx.execute(
            sql`select valor from ${sql.identifier(TABELA)} order by valor`,
          );
          await pausa((i * 7) % 13); // intercala as transações no pool
          await tx.execute(
            sql`insert into ${sql.identifier(TABELA)} (tenant_id, valor) values (${barbearia}::uuid, ${`tmp${i}`})`,
          );
          const durante = await tx.execute(
            sql`select valor from ${sql.identifier(TABELA)} where valor not like 'tmp%' order by valor`,
          );
          if (reverter) throw new Error('reverter');
          return {
            barbearia,
            antes: antes.rows.map((l) => (l as { valor: string }).valor),
            durante: durante.rows.map((l) => (l as { valor: string }).valor),
          };
        })
        .then(
          (r) => r,
          (erro: unknown) => {
            expect((erro as Error).message).toBe('reverter');
            return undefined;
          },
        );
    });
    const resultados = await Promise.all(tarefas);

    expect(resultados.filter((r) => r === undefined)).toHaveLength(10);
    for (const r of resultados) {
      if (!r) continue;
      expect(r.durante).toEqual(esperado[r.barbearia as keyof typeof esperado]);
      // `antes` pode incluir 'tmp*' confirmados por transações anteriores, mas só da própria barbearia.
      expect(r.antes.filter((v) => !v.startsWith('tmp'))).toEqual(
        esperado[r.barbearia as keyof typeof esperado],
      );
    }

    // Conferência administrativa: só as 40 confirmadas gravaram, cada uma na sua barbearia.
    const gravadas = await ambiente.poolAdmin.query<{ tenant_id: string; valor: string }>(
      `select tenant_id, valor from ${TABELA} where valor like 'tmp%'`,
    );
    expect(gravadas.rowCount).toBe(40);
    for (const linha of gravadas.rows) {
      const i = Number(linha.valor.slice(3));
      expect(linha.tenant_id).toBe(i % 2 === 0 ? BARBEARIA_A : BARBEARIA_B);
      expect(i % 5).not.toBe(0);
    }
    await ambiente.poolAdmin.query(`delete from ${TABELA} where valor like 'tmp%'`);
  });

  it('a configuração não persiste na conexão após commit nem após rollback', async () => {
    const pool = novoPool(1);
    const executor = new ExecutorTransacionalPostgres(pool);

    await executor.comBarbearia(BARBEARIA_A, async (tx) => {
      const r = await tx.execute(sql`select current_setting('app.tenant_id', true) as valor`);
      expect(r.rows[0]).toEqual({ valor: BARBEARIA_A });
    });
    expect([null, '']).toContain(await configuracaoDaConexao(pool));

    await expect(
      executor.comBarbearia(BARBEARIA_B, async () => {
        throw new Error('falha');
      }),
    ).rejects.toThrow('falha');
    expect([null, '']).toContain(await configuracaoDaConexao(pool));
  });

  it('falha de rollback não devolve conexão suja ao pool: ela é descartada e a próxima transação é limpa', async () => {
    const pool = novoPool(1);
    const executor = new ExecutorTransacionalPostgres(pool);
    await executor.comBarbearia(BARBEARIA_A, async () => undefined); // aquece: 1 conexão no pool
    expect(pool.totalCount).toBe(1);
    const encerradas: number[] = [];
    pool.on('remove', () => encerradas.push(1));

    // O trabalho derruba a própria conexão no servidor; o ROLLBACK seguinte também falha.
    await expect(
      executor.comBarbearia(BARBEARIA_A, async (tx) => {
        await tx.execute(sql`select pg_terminate_backend(pg_backend_pid())`);
      }),
    ).rejects.toThrow();

    expect(encerradas).toHaveLength(1); // a conexão foi removida do pool (release(erro))
    expect(pool.totalCount).toBe(0);
    expect(pool.idleCount).toBe(0);

    // Próxima transação usa conexão nova, sem configuração herdada.
    const r = await executor.semBarbearia((tx) =>
      tx.execute(sql`select count(*)::int as total from ${sql.identifier(TABELA)}`),
    );
    expect(r.rows[0]).toEqual({ total: 0 });
    expect(pool.totalCount).toBe(1);
  });
});
