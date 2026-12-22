import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { houveVazamento, medirVazamento } from '../../test/verificar-isolamento.js';
import {
  BarbeariaInvalidaError,
  ExecutorTransacionalPostgres,
  PapelInseguroError,
} from './executor-transacional-postgres.js';

const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const TABELA = 'teste_isolamento';

describe('ExecutorTransacional + RLS (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  const pools: pg.Pool[] = [];

  function novoPool(url: string = ambiente.urlApp, max = 1): pg.Pool {
    const pool = new pg.Pool({ connectionString: url, max });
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
      `insert into ${TABELA} (tenant_id, valor) values ($1, 'a1'), ($1, 'a2'), ($2, 'b1')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
  }, 180_000);

  afterAll(async () => {
    await Promise.all(pools.map((p) => p.end().catch(() => undefined)));
    await ambiente?.parar();
  });

  async function valores(executor: ExecutorTransacionalPostgres, barbearia: string | null) {
    const consulta = async (tx: Parameters<Parameters<typeof executor.semBarbearia>[0]>[0]) => {
      const r = await tx.execute(sql`select valor from ${sql.identifier(TABELA)} order by valor`);
      return r.rows.map((l) => (l as { valor: string }).valor);
    };
    return barbearia === null
      ? executor.semBarbearia(consulta)
      : executor.comBarbearia(barbearia, consulta);
  }

  it('A lê só os seus dados e B lê só os seus', async () => {
    const executor = new ExecutorTransacionalPostgres(novoPool());
    expect(await valores(executor, BARBEARIA_A)).toEqual(['a1', 'a2']);
    expect(await valores(executor, BARBEARIA_B)).toEqual(['b1']);
  });

  it('sem barbearia definida não lê nenhuma linha (conexão NOVA)', async () => {
    const executor = new ExecutorTransacionalPostgres(novoPool());
    expect(await valores(executor, null)).toEqual([]);
    const direta = await novoPool().query(`select count(*)::int as total from ${TABELA}`);
    expect(direta.rows[0]).toEqual({ total: 0 });
  });

  it('sem barbearia definida não lê nenhuma linha (conexão REUTILIZADA)', async () => {
    // Pool de 1 conexão: a mesma conexão serve a transação com tenant e as leituras seguintes.
    const pool = novoPool();
    const executor = new ExecutorTransacionalPostgres(pool);
    expect(await valores(executor, BARBEARIA_A)).toEqual(['a1', 'a2']);

    expect(await valores(executor, null)).toEqual([]);
    const direta = await pool.query(`select count(*)::int as total from ${TABELA}`);
    expect(direta.rows[0]).toEqual({ total: 0 });
    const configuracao = await pool.query(`select current_setting('app.tenant_id', true) as valor`);
    expect([null, '']).toContain((configuracao.rows[0] as { valor: string | null }).valor);
  });

  it('a barbearia não vaza para a transação seguinte quando o trabalho falha', async () => {
    const pool = novoPool();
    const executor = new ExecutorTransacionalPostgres(pool);
    await expect(
      executor.comBarbearia(BARBEARIA_A, async () => {
        throw new Error('falha_do_trabalho');
      }),
    ).rejects.toThrow('falha_do_trabalho');
    expect(await valores(executor, null)).toEqual([]);
  });

  it('erro SQL capturado dentro do trabalho não vira commit silencioso: a promessa rejeita e nada é gravado', async () => {
    const pool = novoPool();
    const executor = new ExecutorTransacionalPostgres(pool);
    await expect(
      executor.comBarbearia(BARBEARIA_A, async (tx) => {
        await tx.execute(
          sql`insert into ${sql.identifier(TABELA)} (tenant_id, valor) values (${BARBEARIA_A}, 'capturado')`,
        );
        try {
          await tx.execute(sql`select * from tabela_que_nao_existe`);
        } catch {
          // erro engolido de propósito: a transação fica abortada e o COMMIT vira ROLLBACK
        }
        return 'ok';
      }),
    ).rejects.toThrow();
    const r = await ambiente.poolAdmin.query(
      `select count(*)::int as total from ${TABELA} where valor = 'capturado'`,
    );
    expect(r.rows[0]).toEqual({ total: 0 });
    // a conexão descartada não quebra o uso seguinte
    expect(await valores(executor, BARBEARIA_A)).toEqual(['a1', 'a2']);
  });

  it('recusa identificador de barbearia que não é UUID, sem tocar o banco', async () => {
    const executor = new ExecutorTransacionalPostgres(novoPool());
    for (const invalido of [
      '',
      'abc',
      `${BARBEARIA_A}'; drop table barbearia; --`,
      'x'.repeat(36),
    ]) {
      await expect(executor.comBarbearia(invalido, async () => 1)).rejects.toBeInstanceOf(
        BarbeariaInvalidaError,
      );
    }
  });

  it('falha fechada: recusa papel com BYPASSRLS ou superusuário', async () => {
    for (const url of [ambiente.urlAdmin, ambiente.urlSuper]) {
      const executor = new ExecutorTransacionalPostgres(novoPool(url));
      await expect(executor.comBarbearia(BARBEARIA_A, async () => 1)).rejects.toBeInstanceOf(
        PapelInseguroError,
      );
      await expect(executor.semBarbearia(async () => 1)).rejects.toBeInstanceOf(PapelInseguroError);
    }
  });

  it('prova de sensibilidade: com a RLS desabilitada, a verificação detecta o vazamento', async () => {
    const executor = new ExecutorTransacionalPostgres(novoPool());

    expect(houveVazamento(await medirVazamento(executor, BARBEARIA_A, TABELA))).toBe(false);

    await ambiente.poolAdmin.query(`alter table ${TABELA} disable row level security`);
    try {
      const sem = await medirVazamento(executor, BARBEARIA_A, TABELA);
      expect(houveVazamento(sem)).toBe(true);
      expect(sem).toEqual({ linhasDeOutras: 1, linhasSemBarbearia: 3 });
    } finally {
      await ambiente.poolAdmin.query(`select habilitar_isolamento_por_barbearia('${TABELA}')`);
    }

    expect(houveVazamento(await medirVazamento(executor, BARBEARIA_A, TABELA))).toBe(false);
  });

  it('a sonda de saúde (select 1, sem tenant) segue funcionando com o papel da aplicação', async () => {
    const executor = new ExecutorTransacionalPostgres(novoPool());
    const r = await executor.semBarbearia(async (tx) => tx.execute(sql`select 1 as ok`));
    expect(r.rows[0]).toEqual({ ok: 1 });
  });

  it('SET row_security = off não abre a leitura (a política segue valendo)', async () => {
    const pool = novoPool();
    // Para papel sem BYPASSRLS, off faz a leitura falhar em vez de ignorar a política.
    const cliente = await pool.connect();
    try {
      await cliente.query('set row_security = off');
      await expect(cliente.query(`select * from ${TABELA}`)).rejects.toThrow(/row-level security/);
    } finally {
      cliente.release(new Error('descartar'));
    }
  });
});
