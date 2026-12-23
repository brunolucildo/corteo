import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../../test/relogio-fixo.js';
import { barbearia } from '../../../../infrastructure/esquema/barbearia.js';
import { ExecutorTransacionalPostgres } from '../../../../infrastructure/executor-transacional-postgres.js';
import { PublicadorEventosEmProcesso } from '../../../../infrastructure/publicador-eventos-em-processo.js';
import { ConsultarFusoDaBarbearia } from '../../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { FusoDaBarbearia } from '../../../../nucleo/barbearia/application/portas.js';
import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import {
  AgendamentosAfetados,
  type AgendamentoAfetado,
} from '../../application/horarios/afetados.js';
import { GerirAusencias, GerirFolgas } from '../../application/horarios/excecoes.js';
import { RepositorioProfissionalPostgres } from '../repositorio-profissional-postgres.js';
import {
  RepositorioAusenciasPostgres,
  RepositorioFolgasPostgres,
} from './repositorios-excecoes-postgres.js';

// Dados FICTÍCIOS. Agendamentos afetados por folga e ausência (spec 0014, R15) pelo caso de uso real
// de exceções, em PostgreSQL real. A porta `AgendamentosAfetados` é implementada aqui por SQL direto
// (a implementação de `agendamentos` não pode ser importada daqui: dependency-cruiser). O que se prova
// é a janela local (cruza meia-noite, horário de verão em Nova York) e o filtro de status.
// Barbearia A = São Paulo; B = Nova York (horário de verão em 2027-03-14).

const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';

class FusoDoBanco extends FusoDaBarbearia {
  async ler(tx: TransacaoBanco, barbeariaId: string): Promise<string | undefined> {
    const [linha] = await tx
      .select({ fusoHorario: barbearia.fusoHorario })
      .from(barbearia)
      .where(eq(barbearia.id, barbeariaId))
      .limit(1);
    return linha?.fusoHorario;
  }
}

/** Mesma condição de sobreposição semiaberta da porta real: agendado/confirmado que cruza `[de, ate)`. */
class AfetadosPorSql extends AgendamentosAfetados {
  async noPeriodo(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    de: Date,
    ate: Date,
  ): Promise<AgendamentoAfetado[]> {
    const r = await tx.execute<{ id: string; inicio: Date }>(sql`
      select id, inicio from agendamento
      where tenant_id = ${barbeariaId} and profissional_id = ${profissionalId}
        and status in ('agendado', 'confirmado')
        and inicio < ${ate} and fim > ${de}
      order by inicio`);
    return r.rows.map((linha) => ({ id: linha.id, inicio: new Date(linha.inicio) }));
  }
}

describe('profissionais: agendamentos afetados por folga e ausência (PostgreSQL real, spec 0014 R15)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let folgas: GerirFolgas;
  let ausencias: GerirAusencias;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    const admin = ambiente.poolAdmin;
    await admin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Alfa Ficticia', 'AAAAAAAA', 'America/Sao_Paulo'),
         ($2, 'Beta Ficticia', 'BBBBBBBB', 'America/New_York')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    const relogio = new RelogioFixo(new Date('2026-12-22T12:00:00.000Z'));
    const executor = new ExecutorTransacionalPostgres(pool);
    const profissionais = new RepositorioProfissionalPostgres();
    const fuso = new ConsultarFusoDaBarbearia(new FusoDoBanco());
    const publicador = new PublicadorEventosEmProcesso();
    const afetados = new AfetadosPorSql();
    folgas = new GerirFolgas(
      executor,
      profissionais,
      new RepositorioFolgasPostgres(),
      relogio,
      fuso,
      publicador,
      afetados,
    );
    ausencias = new GerirAusencias(
      executor,
      profissionais,
      new RepositorioAusenciasPostgres(),
      relogio,
      fuso,
      publicador,
      afetados,
    );
  });

  afterAll(async () => {
    await pool?.end();
    await ambiente?.parar();
  });

  /** Profissional, cliente e conta de quem criou, direto no banco de teste. */
  async function cenario(barbeariaId: string, nome: string) {
    const admin = ambiente.poolAdmin;
    const conta = await admin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      [nome, `${randomUUID()}@exemplo.invalid`, 'hash-ficticio'],
    );
    const profissional = await admin.query<{ id: string }>(
      `insert into profissional (tenant_id, nome_exibicao, ativo, criado_em, atualizado_em)
       values ($1, $2, true, now(), now()) returning id`,
      [barbeariaId, nome],
    );
    const cliente = await admin.query<{ id: string }>(
      `insert into cliente (tenant_id, nome, ativo, criado_em, atualizado_em)
       values ($1, 'Cliente Ficticio', true, now(), now()) returning id`,
      [barbeariaId],
    );
    return {
      conta: conta.rows[0]!.id,
      profissional: profissional.rows[0]!.id,
      cliente: cliente.rows[0]!.id,
    };
  }

  async function semear(
    barbeariaId: string,
    c: { conta: string; profissional: string; cliente: string },
    inicio: string,
    fim: string,
    status: string,
  ): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into agendamento (tenant_id, cliente_id, profissional_id, inicio, fim, status, origem,
           criado_por_conta_id, criado_em, atualizado_em)
       values ($1, $2, $3, $4, $5, $6, 'administrador', $7, now(), now()) returning id`,
      [barbeariaId, c.cliente, c.profissional, inicio, fim, status, c.conta],
    );
    return r.rows[0]!.id;
  }

  it('folga: só agendado e confirmado do dia entram; cancelado, concluído e outro dia ficam fora', async () => {
    const barbeariaId = BARBEARIA_A;
    const c = await cenario(barbeariaId, 'Folga afetados');
    const agendado = await semear(
      barbeariaId,
      c,
      '2027-01-11T13:00:00.000Z',
      '2027-01-11T13:30:00.000Z',
      'agendado',
    );
    const confirmado = await semear(
      barbeariaId,
      c,
      '2027-01-11T18:00:00.000Z',
      '2027-01-11T18:30:00.000Z',
      'confirmado',
    );
    await semear(
      barbeariaId,
      c,
      '2027-01-11T16:00:00.000Z',
      '2027-01-11T16:30:00.000Z',
      'cancelado',
    );
    await semear(
      barbeariaId,
      c,
      '2027-01-11T14:00:00.000Z',
      '2027-01-11T14:30:00.000Z',
      'concluido',
    );
    const outroDia = await semear(
      barbeariaId,
      c,
      '2027-01-12T13:00:00.000Z',
      '2027-01-12T13:30:00.000Z',
      'agendado',
    );

    const criada = await folgas.criar(
      { barbeariaId, profissionalId: c.profissional },
      { data: '2027-01-11' },
    );
    const ids = criada.agendamentosAfetados.map((a) => a.id).sort();
    expect(ids).toEqual([agendado, confirmado].sort());
    expect(ids).not.toContain(outroDia);
    expect(criada.agendamentosAfetados.find((a) => a.id === agendado)).toMatchObject({
      data: '2027-01-11',
      hora: '10:00',
    });
  });

  it('ausência de férias: agendamento que cruza a meia-noite de véspera entra; o dia seguinte fica de fora', async () => {
    const barbeariaId = BARBEARIA_A;
    const c = await cenario(barbeariaId, 'Ferias meia-noite');
    // 2027-01-10 23:50 até 2027-01-11 00:20 (São Paulo, -03:00): cruza a meia-noite.
    const cruza = await semear(
      barbeariaId,
      c,
      '2027-01-11T02:50:00.000Z',
      '2027-01-11T03:20:00.000Z',
      'agendado',
    );
    await semear(
      barbeariaId,
      c,
      '2027-01-10T12:00:00.000Z',
      '2027-01-10T12:30:00.000Z',
      'agendado',
    );
    const fora = await semear(
      barbeariaId,
      c,
      '2027-01-13T13:00:00.000Z',
      '2027-01-13T13:30:00.000Z',
      'agendado',
    );

    const criada = await ausencias.criar(
      { barbeariaId, profissionalId: c.profissional },
      {
        tipo: 'ferias',
        dataInicio: '2027-01-11',
        dataFim: '2027-01-12',
        motivo: undefined,
      },
    );
    const ids = criada.agendamentosAfetados.map((a) => a.id);
    expect(ids).toEqual([cruza]);
    expect(ids).not.toContain(fora);
  });

  it('horário de verão em Nova York: a ausência cobre o dia local, não as 24 horas em UTC', async () => {
    // 2027-03-14 é o início do horário de verão nos EUA (02:00 vira 03:00).
    const barbeariaId = BARBEARIA_B;
    const c = await cenario(barbeariaId, 'Verao NY');
    // 13/03 23:30 (-05:00) até 14/03 00:30 (-05:00): cruza a meia-noite e entra no dia 14.
    const cruzaParaDia14 = await semear(
      barbeariaId,
      c,
      '2027-03-14T04:30:00.000Z',
      '2027-03-14T05:30:00.000Z',
      'confirmado',
    );
    // 14/03 12:00 (-04:00, já no verão).
    const dia14 = await semear(
      barbeariaId,
      c,
      '2027-03-14T16:00:00.000Z',
      '2027-03-14T16:30:00.000Z',
      'agendado',
    );
    // 15/03 10:00 (-04:00): dia seguinte ao da ausência.
    const dia15 = await semear(
      barbeariaId,
      c,
      '2027-03-15T14:00:00.000Z',
      '2027-03-15T14:30:00.000Z',
      'agendado',
    );

    const criada = await ausencias.criar(
      { barbeariaId, profissionalId: c.profissional },
      {
        tipo: 'ausencia',
        dataInicio: '2027-03-14',
        dataFim: '2027-03-14',
        motivo: 'Motivo fictício',
      },
    );
    const ids = criada.agendamentosAfetados.map((a) => a.id).sort();
    expect(ids).toEqual([cruzaParaDia14, dia14].sort());
    expect(ids).not.toContain(dia15);
  });
});
