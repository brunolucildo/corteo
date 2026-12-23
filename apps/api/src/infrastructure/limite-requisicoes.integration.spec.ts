import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { RelogioFixo } from '../../test/relogio-fixo.js';
import type { RegraLimite } from '../shared/limite-requisicoes.js';
import { ExecutorTransacionalPostgres } from './executor-transacional-postgres.js';
import { chaveDoLimite, LimiteRequisicoesPostgres } from './limite-requisicoes-postgres.js';

const SEGREDO = 'limite-segredo-ficticio-de-teste-com-mais-de-32-bytes';
const MIN = 60 * 1000;
const REGRA: RegraLimite = { escopo: 'teste', maximo: 5, janelaMs: 15 * MIN, bloqueioMs: 15 * MIN };
const PARTES = ['pessoa@exemplo.invalid', '203.0.113.5'];

describe('LimiteRequisicoesPostgres (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let limite: LimiteRequisicoesPostgres;
  const relogio = new RelogioFixo();

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 12 });
    limite = new LimiteRequisicoesPostgres(new ExecutorTransacionalPostgres(pool), SEGREDO);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await ambiente?.parar();
  });

  async function reservas(n: number, partes = PARTES, regra = REGRA) {
    const saida = [];
    for (let i = 0; i < n; i += 1)
      saida.push(await limite.reservar(regra, partes, relogio.agora()));
    return saida;
  }

  it('permite até o máximo; a seguinte é bloqueada com Retry-After de 15 min', async () => {
    const r = await reservas(6, ['a@exemplo.invalid', '203.0.113.1']);
    expect(r.slice(0, 5).every((x) => x.permitido)).toBe(true);
    expect(r[5]).toEqual({ permitido: false, retentarEmSegundos: 900 });
  });

  it('o bloqueio expira exatamente após 15 min e o contador recomeça', async () => {
    const p = ['b@exemplo.invalid', '203.0.113.2'];
    await reservas(6, p);
    relogio.avancarMs(10 * MIN);
    expect(await limite.reservar(REGRA, p, relogio.agora())).toEqual({
      permitido: false,
      retentarEmSegundos: 300,
    });
    relogio.avancarMs(5 * MIN);
    expect((await limite.reservar(REGRA, p, relogio.agora())).permitido).toBe(true);
    const mais = await reservas(4, p);
    expect(mais.every((x) => x.permitido)).toBe(true);
    expect((await limite.reservar(REGRA, p, relogio.agora())).permitido).toBe(false);
  });

  it('falhas fora da janela não acumulam (janela de 15 min a partir da primeira falha)', async () => {
    const p = ['c@exemplo.invalid', '203.0.113.3'];
    await reservas(4, p);
    relogio.avancarMs(15 * MIN);
    expect((await reservas(5, p)).every((x) => x.permitido)).toBe(true);
    expect((await limite.reservar(REGRA, p, relogio.agora())).permitido).toBe(false);
  });

  it('zerar apaga o contador (sucesso) e é idempotente', async () => {
    const p = ['d@exemplo.invalid', '203.0.113.4'];
    await reservas(4, p);
    await limite.zerar(REGRA, p);
    await limite.zerar(REGRA, p);
    expect((await reservas(5, p)).every((x) => x.permitido)).toBe(true);
  });

  it('chaves independentes por e-mail, por IP e por escopo', async () => {
    await reservas(6, ['e@exemplo.invalid', '203.0.113.6']);
    expect(
      (await limite.reservar(REGRA, ['e@exemplo.invalid', '203.0.113.7'], relogio.agora()))
        .permitido,
    ).toBe(true);
    expect(
      (await limite.reservar(REGRA, ['f@exemplo.invalid', '203.0.113.6'], relogio.agora()))
        .permitido,
    ).toBe(true);
    const outro = { ...REGRA, escopo: 'outro' };
    expect(
      (await limite.reservar(outro, ['e@exemplo.invalid', '203.0.113.6'], relogio.agora()))
        .permitido,
    ).toBe(true);
  });

  it('consultar só lê: não conta e reflete o bloqueio; reservar conta', async () => {
    const p = ['g@exemplo.invalid', '203.0.113.8'];
    for (let i = 0; i < 6; i += 1) {
      expect((await limite.consultar(REGRA, p, relogio.agora())).permitido).toBe(i < 5);
      await limite.reservar(REGRA, p, relogio.agora());
    }
    const linhas = await ambiente.poolAdmin.query<{ falhas: number }>(
      'select falhas from limite_tentativa where chave = $1',
      [chaveDoLimite(SEGREDO, REGRA, p)],
    );
    expect(linhas.rows[0]?.falhas).toBe(6);
    const bloqueado = await limite.consultar(REGRA, p, relogio.agora());
    expect(bloqueado).toEqual({ permitido: false, retentarEmSegundos: 900 });
    relogio.avancarMs(15 * MIN);
    expect((await limite.consultar(REGRA, p, relogio.agora())).permitido).toBe(true);
  });

  it('CONCORRÊNCIA: 40 reservas paralelas da mesma chave deixam passar exatamente 5', async () => {
    const p = ['h@exemplo.invalid', '203.0.113.9'];
    const r = await Promise.all(
      Array.from({ length: 40 }, () => limite.reservar(REGRA, p, relogio.agora())),
    );
    expect(r.filter((x) => x.permitido)).toHaveLength(5);
    expect(r.filter((x) => !x.permitido)).toHaveLength(35);
    const linhas = await ambiente.poolAdmin.query<{ falhas: number }>(
      'select falhas from limite_tentativa where chave = $1',
      [chaveDoLimite(SEGREDO, REGRA, p)],
    );
    expect(linhas.rows[0]?.falhas).toBe(40);
  });

  it('a tabela guarda só HMAC: nem e-mail nem IP aparecem em nenhuma coluna', async () => {
    const r = await ambiente.poolAdmin.query<{ achados: number }>(
      `select count(*)::int as achados from limite_tentativa
        where limite_tentativa::text like '%exemplo.invalid%' or limite_tentativa::text like '%203.0.113%'`,
    );
    expect(r.rows[0]?.achados).toBe(0);
  });

  it('sem segredo válido nenhuma operação funciona (falha fechada)', async () => {
    const sem = new LimiteRequisicoesPostgres(new ExecutorTransacionalPostgres(pool), 'curto');
    await expect(sem.reservar(REGRA, PARTES, relogio.agora())).rejects.toThrow(
      'limite_segredo_invalido',
    );
    await expect(sem.consultar(REGRA, PARTES, relogio.agora())).rejects.toThrow(
      'limite_segredo_invalido',
    );
  });
});
