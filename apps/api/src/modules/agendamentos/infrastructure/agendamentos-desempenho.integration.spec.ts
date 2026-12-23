import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGORA,
  BARBEARIA_A,
  criarProfissional,
  criarServico,
  executarServico,
  jornadaCompleta,
  montar,
  prepararCenario,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';

// Dados FICTÍCIOS. Desempenho da consulta de horários (spec 0012, §4.4) com PostgreSQL real:
// número de consultas, plano de `ocupacoes` como `corteo_app` e tempo com 20 profissionais.
// Os números são registrados na saída; não há limite de tempo apertado (ambiente varia).

const DIA = '2027-01-11';
const MEDICOES = 3;

/** Texto e parâmetros de cada comando que o cliente do `pg` executou dentro do `trabalho`. */
async function comando<T>(
  trabalho: () => Promise<T>,
): Promise<{ resultado: T; consultas: { texto: string; valores: unknown[] }[] }> {
  const espiao = vi.spyOn(pg.Client.prototype, 'query');
  try {
    const resultado = await trabalho();
    const consultas = espiao.mock.calls.map((args: unknown[]) => {
      const primeiro = args[0];
      if (typeof primeiro === 'string') {
        return { texto: primeiro, valores: Array.isArray(args[1]) ? args[1] : [] };
      }
      const objeto = primeiro as { text?: string; values?: unknown[] };
      const valores = objeto.values ?? (Array.isArray(args[1]) ? args[1] : []);
      return { texto: objeto.text ?? '', valores };
    });
    return { resultado, consultas };
  } finally {
    espiao.mockRestore();
  }
}

describe('agendamentos: desempenho da consulta de horários (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let m: Montagem;
  let c: Cenario;
  let serie = 0;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    c = await prepararCenario(ambiente.poolAdmin);
    m = await montar(ambiente);
  }, 180_000);

  afterAll(async () => {
    await m?.fechar();
    await ambiente?.parar();
  });

  beforeEach(() => {
    m.relogio.definir(AGORA);
  });

  async function servico(intervalo: number): Promise<string> {
    serie += 1;
    return criarServico(ambiente.poolAdmin, BARBEARIA_A, c.categoriaA, {
      nome: `Desempenho ${serie}`,
      duracao: 30,
      intervalo,
    });
  }

  async function profissional(servicos: string[], inicio = 480, fim = 1200): Promise<string> {
    const id = await criarProfissional(
      ambiente.poolAdmin,
      BARBEARIA_A,
      `Prof ${randomUUID().slice(0, 8)}`,
      null,
      true,
    );
    await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, id, inicio, fim);
    for (const s of servicos) await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, s);
    return id;
  }

  function consultar(servicoIds: string[], profissionalId: string) {
    return m.horarios.executar({
      barbeariaId: BARBEARIA_A,
      contaId: c.contaAdmin,
      papel: 'administrador',
      filtro: { data: DIA, servicoIds, profissionalId },
    });
  }

  it('o número de consultas não cresce com o número de profissionais', async () => {
    const s = await servico(15);
    const um = await profissional([s]);
    await consultar([s], um); // aquece a conexão antes de contar
    const explicito = await comando(() => consultar([s], um));
    expect(explicito.resultado.inicios.length).toBeGreaterThan(0);

    // "Qualquer" com 1, 5 e 20 candidatos: o mesmo caminho, só muda quantos entram no laço.
    const porCandidatos = new Map<number, number>();
    let candidatos = 1;
    for (const total of [1, 5, 20]) {
      while (candidatos < total) {
        await profissional([s]);
        candidatos += 1;
      }
      const { consultas, resultado } = await comando(() => consultar([s], 'qualquer'));
      expect(resultado.inicios.length).toBeGreaterThan(0);
      porCandidatos.set(total, consultas.length);
    }
    process.stdout.write(
      `\n[consultas ao banco: um profissional escolhido ${explicito.consultas.length}; ` +
        `"qualquer" com 1/5/20 candidatos ${[...porCandidatos.values()].join('/')}]\n`,
    );
    expect(new Set(porCandidatos.values()).size).toBe(1);
  }, 120_000);

  it('plano de `ocupacoes` como corteo_app: usa índice do profissional, sem varredura da tabela', async () => {
    const s = await servico(15);
    const profissionais: string[] = [];
    for (let i = 0; i < 20; i++) profissionais.push(await profissional([s]));
    // Clientes distintos (como numa barbearia real), para o plano não depender de um cliente só.
    const clientes = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
       select $1, null, 'Cliente ficticio ' || k, true, now(), now() from generate_series(1, 1000) k
       returning id`,
      [BARBEARIA_A],
    );
    const idsClientes = clientes.rows.map((linha) => linha.id);
    // ~4.000 agendamentos por profissional (um a cada 2 h, sem sobreposição), desde 2026-06-01.
    await ambiente.poolAdmin.query(
      `insert into agendamento (id, tenant_id, cliente_id, profissional_id, inicio, fim, status, origem,
           criado_por_conta_id, criado_em, atualizado_em)
       select gen_random_uuid(), $1, ($2::uuid[])[1 + (k % cardinality($2::uuid[]))], p.id,
              timestamptz '2026-06-01 00:00:00-03' + k * interval '2 hours',
              timestamptz '2026-06-01 00:00:00-03' + k * interval '2 hours' + interval '30 minutes',
              'agendado', 'administrador', $3, now(), now()
         from generate_series(1, 4000) k
        cross join (select id from profissional where tenant_id = $1 and id = any($4::uuid[])) p`,
      [BARBEARIA_A, idsClientes, c.contaAdmin, profissionais],
    );
    await ambiente.poolAdmin.query('analyze agendamento');

    const { consultas } = await comando(() => consultar([s], 'qualquer'));
    const ocupacao = consultas.find(
      (q) =>
        /from "agendamento"/.test(q.texto) &&
        /"fim"/.test(q.texto) &&
        /"profissional_id" in/.test(q.texto),
    );
    expect(ocupacao, 'a consulta de ocupações deveria ter sido executada').toBeDefined();

    const cliente = await m.pool.connect();
    let plano: string;
    try {
      await cliente.query('begin');
      await cliente.query("select set_config('app.tenant_id', $1, true)", [BARBEARIA_A]);
      const r = await cliente.query<Record<string, string>>(
        `explain (analyze, buffers) ${ocupacao!.texto}`,
        ocupacao!.valores,
      );
      await cliente.query('commit');
      plano = r.rows.map((linha) => Object.values(linha)[0]).join('\n');
    } catch (erro) {
      await cliente.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
    process.stdout.write(`\n[EXPLAIN ocupacoes como corteo_app]\n${plano}\n`);
    expect(plano).toContain('agendamento_profissional_idx');
    expect(plano).not.toMatch(/Seq Scan on agendamento\b/);
  }, 180_000);

  it('tempo com 20 profissionais e passo de 1 minuto (medido, sem limite apertado)', async () => {
    const s = await servico(1);
    const profissionais: string[] = [];
    for (let i = 0; i < 20; i++) profissionais.push(await profissional([s], 480, 1200));

    const tempos: number[] = [];
    let inicios = 0;
    for (let i = 0; i < MEDICOES; i++) {
      const inicio = performance.now();
      const r = await consultar([s], 'qualquer');
      tempos.push(performance.now() - inicio);
      inicios = r.inicios.length;
    }
    tempos.sort((a, b) => a - b);
    const mediana = tempos[Math.floor(tempos.length / 2)]!;
    process.stdout.write(
      `\n[tempo consulta 'qualquer', 20 profissionais, passo 1 min: mediana ${mediana.toFixed(1)} ms; ` +
        `todas ${tempos.map((t) => t.toFixed(1)).join(', ')} ms; ${inicios} inícios]\n`,
    );
    expect(inicios).toBeGreaterThan(0);
    // Teto de sanidade bem folgado: pega um algoritmo quadrático, não variação de máquina.
    expect(mediana).toBeLessThan(10_000);
  }, 180_000);
});
