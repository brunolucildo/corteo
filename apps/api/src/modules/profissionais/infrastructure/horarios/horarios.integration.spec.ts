import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../../test/relogio-fixo.js';
import { auditarCatalogo } from '../../../../../test/verificar-catalogo.js';
import { houveVazamento, medirVazamento } from '../../../../../test/verificar-isolamento.js';
import { ConsultarFusoDaBarbearia } from '../../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { FusoDaBarbearia } from '../../../../nucleo/barbearia/application/portas.js';
import { barbearia } from '../../../../infrastructure/esquema/barbearia.js';
import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import { ExecutorTransacionalPostgres } from '../../../../infrastructure/executor-transacional-postgres.js';
import type { DisponibilidadeDoProfissionalAlterada } from '../../../../shared/eventos.js';
import { PublicadorEventosEmProcesso } from '../../../../infrastructure/publicador-eventos-em-processo.js';
import { AlterarDiaDaJornada, ConsultarJornada } from '../../application/horarios/jornada.js';
import { ConsultarDisponibilidade } from '../../application/horarios/consultar-disponibilidade.js';
import {
  GerirAusencias,
  GerirBloqueios,
  GerirFolgas,
} from '../../application/horarios/excecoes.js';
import { FolgaRepetidaError, ProfissionalNaoEncontradoError } from '../../application/erros.js';
import { DadosProfissionalInvalidosError } from '../../domain/erros.js';
import { RepositorioProfissionalPostgres } from '../repositorio-profissional-postgres.js';
import { RepositorioJornadaPostgres } from './repositorio-jornada-postgres.js';
import { ExcecoesNoPeriodoPostgres } from './excecoes-no-periodo-postgres.js';
import {
  RepositorioAusenciasPostgres,
  RepositorioBloqueiosPostgres,
  RepositorioFolgasPostgres,
} from './repositorios-excecoes-postgres.js';

// Dados FICTÍCIOS. Spec 0008 em PostgreSQL real, pelo papel da aplicação (corteo_app): catálogo, grants,
// FK composta, isolamento A×B, regras de intervalo, exceções, concorrência, períodos e fuso.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const BARBEARIA_C = '33333333-3333-4333-8333-333333333333';
const PROF_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROF_A2 = 'abababab-abab-4aba-8aba-abababababab';
const PROF_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROF_C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TABELAS_HORARIO = ['jornada_faixa', 'jornada_intervalo', 'folga', 'ausencia', 'bloqueio'];
const PRIVILEGIO_INSUFICIENTE = '42501';
const FK_VIOLADA = '23503';
const CHECK_VIOLADA = '23514';
const DOMINGO_2027_01_10 = '2027-01-10';
const T0 = new Date('2026-12-22T12:00:00.000Z');
const T1 = new Date('2026-12-22T13:00:00.000Z');

/** O aviso do R15 é provado em `agendamentos`; aqui não há agendamento nenhum. */
const semAgendamentos = { noPeriodo: () => Promise.resolve([]) };

function codigoDoErro(erro: unknown): string | undefined {
  let atual: unknown = erro;
  for (let p = 0; p < 5 && typeof atual === 'object' && atual; p++) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) return codigo;
    atual = (atual as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Entrada completa do dia (as duas listas são obrigatórias no tipo; o que não é enviado vai `undefined`). */
function dia(parcial: { faixas?: unknown; intervalos?: unknown }) {
  return { faixas: undefined, intervalos: undefined, ...parcial };
}

const faixa = (inicio: string, fim: string) => ({ inicio, fim });

describe('horários do profissional (PostgreSQL real, spec 0008)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let relogio: RelogioFixo;
  let alterarDia: AlterarDiaDaJornada;
  let consultarJornada: ConsultarJornada;
  let disponibilidade: ConsultarDisponibilidade;
  let folgas: GerirFolgas;
  let ausencias: GerirAusencias;
  let bloqueios: GerirBloqueios;
  const publicador = new PublicadorEventosEmProcesso();
  const avisos: DisponibilidadeDoProfissionalAlterada[] = [];
  publicador.assinar<DisponibilidadeDoProfissionalAlterada>(
    'DisponibilidadeDoProfissionalAlterada',
    async (aviso) => void avisos.push(aviso),
  );

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Alfa Ficticia', 'AAAAAAAA', 'America/Sao_Paulo'),
         ($2, 'Beta Ficticia', 'BBBBBBBB', 'America/New_York'),
         ($3, 'Gama Ficticia', 'CCCCCCCC', 'America/Santiago')`,
      [BARBEARIA_A, BARBEARIA_B, BARBEARIA_C],
    );
    const semear = (id: string, tenant: string, nome: string) =>
      ambiente.poolAdmin.query(
        `insert into profissional (id, tenant_id, nome_exibicao, ativo, criado_em, atualizado_em)
         values ($1, $2, $3, true, $4, $4)`,
        [id, tenant, nome, T0],
      );
    await semear(PROF_A, BARBEARIA_A, 'Ana Ficticia');
    await semear(PROF_A2, BARBEARIA_A, 'Bia Ficticia');
    await semear(PROF_B, BARBEARIA_B, 'Carla Ficticia');
    await semear(PROF_C, BARBEARIA_C, 'Dani Ficticia');

    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 8 });
    executor = new ExecutorTransacionalPostgres(pool);
    relogio = new RelogioFixo(T0);
    const profissionais = new RepositorioProfissionalPostgres();
    const jornadas = new RepositorioJornadaPostgres();
    const fuso = new ConsultarFusoDaBarbearia(new FusoDaBarbeariaDoBanco());
    alterarDia = new AlterarDiaDaJornada(executor, profissionais, jornadas, relogio, publicador);
    consultarJornada = new ConsultarJornada(executor, profissionais, jornadas);
    disponibilidade = new ConsultarDisponibilidade(
      executor,
      profissionais,
      jornadas,
      new ExcecoesNoPeriodoPostgres(),
      fuso,
      relogio,
    );
    folgas = new GerirFolgas(
      executor,
      profissionais,
      new RepositorioFolgasPostgres(),
      relogio,
      fuso,
      publicador,
      semAgendamentos,
    );
    ausencias = new GerirAusencias(
      executor,
      profissionais,
      new RepositorioAusenciasPostgres(),
      relogio,
      fuso,
      publicador,
      semAgendamentos,
    );
    bloqueios = new GerirBloqueios(
      executor,
      profissionais,
      new RepositorioBloqueiosPostgres(),
      relogio,
      fuso,
      publicador,
      semAgendamentos,
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  /**
   * Porta de fuso (aplicação do núcleo) lida pelo papel da aplicação, na transação do chamador. Adaptador
   * de TESTE: a implementação de produção fica no núcleo e não é importada daqui (regra de dependências).
   */
  class FusoDaBarbeariaDoBanco extends FusoDaBarbearia {
    async ler(tx: TransacaoBanco, barbeariaId: string): Promise<string | undefined> {
      const [linha] = await tx
        .select({ fusoHorario: barbearia.fusoHorario })
        .from(barbearia)
        .where(eq(barbearia.id, barbeariaId))
        .limit(1);
      return linha?.fusoHorario;
    }
  }

  /** Erro lançado pelo caso de uso (ou `undefined` se não lançou). */
  async function erroDe(trabalho: () => Promise<unknown>): Promise<unknown> {
    try {
      await trabalho();
      return undefined;
    } catch (erro) {
      return erro;
    }
  }

  const alvo = (barbeariaId: string, profissionalId: string) => ({ barbeariaId, profissionalId });

  /** Profissional novo, sem regras herdadas de outros testes (períodos e paginação dependem disso). */
  async function novoProfissional(barbeariaId: string, nome: string): Promise<string> {
    const id = randomUUID();
    await ambiente.poolAdmin.query(
      `insert into profissional (id, tenant_id, nome_exibicao, ativo, criado_em, atualizado_em)
       values ($1, $2, $3, true, $4, $4)`,
      [id, barbeariaId, nome, T0],
    );
    return id;
  }

  /** Lê o estado gravado pelo papel administrativo (conferência; não exercita o código). */
  async function jornadaDireta(profissional: string, diaSemana: number) {
    const faixas = await ambiente.poolAdmin.query<{ id: string; i: number; f: number }>(
      `select id, inicio_minuto as i, fim_minuto as f from jornada_faixa
        where profissional_id = $1 and dia_semana = $2 order by inicio_minuto`,
      [profissional, diaSemana],
    );
    const intervalos = await ambiente.poolAdmin.query<{ id: string; i: number; f: number }>(
      `select id, inicio_minuto as i, fim_minuto as f from jornada_intervalo
        where profissional_id = $1 and dia_semana = $2 order by inicio_minuto`,
      [profissional, diaSemana],
    );
    return {
      faixas: faixas.rows.map((r) => [r.i, r.f]),
      faixaIds: faixas.rows.map((r) => r.id),
      intervalos: intervalos.rows.map((r) => [r.i, r.f]),
      intervaloIds: intervalos.rows.map((r) => r.id),
    };
  }

  /** Jornada inteira de um profissional de 09:00 a 18:00, para os testes de exceções. */
  async function jornadaCheia(barbeariaId: string, profissionalId: string) {
    for (let d = 0; d < 7; d++) {
      await alterarDia.executar({
        barbeariaId,
        profissionalId,
        diaSemana: String(d),
        entrada: dia({ faixas: [faixa('09:00', '18:00')] }),
      });
    }
  }

  const pagina = (periodo: 'atuais' | 'passados' | 'todos', tamanho = 20, numero = 1) => ({
    pagina: numero,
    tamanho,
    periodo,
  });

  describe('catálogo, grants e chaves (conferidos no banco)', () => {
    it('as cinco tabelas existem, com RLS habilitada e forçada, e o catálogo inteiro passa', async () => {
      await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
      const r = await ambiente.poolAdmin.query<{ relname: string; rls: boolean; forcada: boolean }>(
        `select relname, relrowsecurity as rls, relforcerowsecurity as forcada
           from pg_class where relname = any($1::text[]) order by relname`,
        [TABELAS_HORARIO],
      );
      expect(r.rows.map((x) => x.relname)).toEqual([...TABELAS_HORARIO].sort());
      for (const linha of r.rows) {
        expect(linha.rls, linha.relname).toBe(true);
        expect(linha.forcada, linha.relname).toBe(true);
      }
    });

    it('nenhuma das cinco tabelas concede privilégio a PUBLIC', async () => {
      const r = await ambiente.poolAdmin.query<{ n: number }>(
        `select count(*)::int as n from pg_class c, aclexplode(c.relacl) a
          where c.relname = any($1::text[]) and a.grantee = 0`,
        [TABELAS_HORARIO],
      );
      expect(r.rows[0]!.n).toBe(0);
    });

    it('jornada_faixa e jornada_intervalo não aceitam UPDATE pelo papel da aplicação', async () => {
      for (const tabela of ['jornada_faixa', 'jornada_intervalo']) {
        const erro = await erroDe(() =>
          executor.comBarbearia(BARBEARIA_A, (tx) =>
            tx.execute(sql.raw(`update ${tabela} set inicio_minuto = inicio_minuto`)),
          ),
        );
        expect(codigoDoErro(erro), tabela).toBe(PRIVILEGIO_INSUFICIENTE);
      }
    });

    it('folga, ausência e bloqueio só alteram as colunas editáveis', async () => {
      await executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.execute(
          `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
           values ('${BARBEARIA_A}', '${PROF_A}', now(), '2027-05-01', now())`,
        ),
      );
      expect(
        codigoDoErro(
          await erroDe(() =>
            executor.comBarbearia(BARBEARIA_A, (tx) =>
              tx.execute(sql.raw(`update folga set profissional_id = '${PROF_A2}'`)),
            ),
          ),
        ),
      ).toBe(PRIVILEGIO_INSUFICIENTE);
      expect(
        codigoDoErro(
          await erroDe(() =>
            executor.comBarbearia(BARBEARIA_A, (tx) =>
              tx.execute(sql.raw(`update bloqueio set criado_em = now()`)),
            ),
          ),
        ),
      ).toBe(PRIVILEGIO_INSUFICIENTE);
      expect(
        codigoDoErro(
          await erroDe(() =>
            executor.comBarbearia(BARBEARIA_A, (tx) =>
              tx.execute(sql.raw(`update ausencia set criado_em = now()`)),
            ),
          ),
        ),
      ).toBe(PRIVILEGIO_INSUFICIENTE);
      // Colunas editáveis passam (e não afetam outras barbearias).
      await executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.execute(
          `update folga set data = '2027-05-02', atualizado_em = now() where data = '2027-05-01'`,
        ),
      );
    });

    it('FK composta: profissional de A não aceita regra com tenant de B (23503, pelo papel administrativo)', async () => {
      const erro = await ambiente.poolAdmin
        .query(
          `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
           values ($1, $2, now(), '2027-06-01', now())`,
          [BARBEARIA_B, PROF_A],
        )
        .catch((e: unknown) => e);
      expect(codigoDoErro(erro)).toBe(FK_VIOLADA);
    });

    it('CHECK de minutos recusa intervalo vazio ou acima de 24:00', async () => {
      const erro = await ambiente.poolAdmin
        .query(
          `insert into bloqueio (tenant_id, profissional_id, criado_em, data, inicio_minuto, fim_minuto, atualizado_em)
           values ($1, $2, now(), '2027-06-01', 600, 600, now())`,
          [BARBEARIA_A, PROF_A],
        )
        .catch((e: unknown) => e);
      expect(codigoDoErro(erro)).toBe(CHECK_VIOLADA);
    });
  });

  describe('isolamento A×B', () => {
    it('nenhuma das cinco tabelas vaza linhas entre barbearias, nem sem barbearia definida', async () => {
      await executor.comBarbearia(BARBEARIA_B, (tx) =>
        tx.execute(
          `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
           values ('${BARBEARIA_B}', '${PROF_B}', now(), '2027-07-01', now())`,
        ),
      );
      for (const tabela of TABELAS_HORARIO) {
        const medido = await medirVazamento(executor, BARBEARIA_A, tabela);
        expect(houveVazamento(medido), tabela).toBe(false);
      }
    });

    it('profissional de B não é visto por A: 404 em todas as leituras', async () => {
      await expect(
        disponibilidade.executar({
          barbeariaId: BARBEARIA_A,
          papel: 'administrador',
          profissionalId: PROF_B,
          data: DOMINGO_2027_01_10,
          dias: '1',
        }),
      ).rejects.toThrow(ProfissionalNaoEncontradoError);
      await expect(folgas.listar(alvo(BARBEARIA_A, PROF_B), pagina('todos'))).rejects.toThrow(
        ProfissionalNaoEncontradoError,
      );
      await expect(consultarJornada.executar(BARBEARIA_A, PROF_B)).rejects.toThrow(
        ProfissionalNaoEncontradoError,
      );
    });

    it('regra de A não é alterada nem removida por B (404)', async () => {
      const criada = await folgas.criar(alvo(BARBEARIA_A, PROF_A), { data: '2027-08-01' });
      await expect(
        folgas.alterar(alvo(BARBEARIA_B, PROF_B), criada.id, { data: '2027-08-02' }),
      ).rejects.toThrow(ProfissionalNaoEncontradoError);
      await expect(folgas.remover(alvo(BARBEARIA_B, PROF_B), criada.id)).rejects.toThrow(
        ProfissionalNaoEncontradoError,
      );
      await expect(folgas.remover(alvo(BARBEARIA_A, PROF_A2), criada.id)).rejects.toThrow(
        ProfissionalNaoEncontradoError,
      );
      const direta = await ambiente.poolAdmin.query<{ data: string }>(
        'select data::text as data from folga where id = $1',
        [criada.id],
      );
      expect(direta.rows[0]!.data).toBe('2027-08-01');
    });
  });

  describe('jornada: intervalos, validação do estado resultante e concorrência', () => {
    it('intervalo fora da jornada é 400 em `intervalos` e nada é gravado', async () => {
      const erro = await alterarDia
        .executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A,
          diaSemana: '1',
          entrada: dia({
            faixas: [faixa('09:00', '12:00')],
            intervalos: [faixa('13:00', '14:00')],
          }),
        })
        .catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(DadosProfissionalInvalidosError);
      expect((erro as DadosProfissionalInvalidosError).erros.map((e) => e.campo)).toContain(
        'intervalos',
      );
      expect((await jornadaDireta(PROF_A, 1)).faixas).toEqual([]);
    });

    it('intervalos sobrepostos são 400; faixas contíguas formam um bloco e o intervalo que cabe na união vale', async () => {
      await expect(
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A,
          diaSemana: '2',
          entrada: dia({
            faixas: [faixa('09:00', '18:00')],
            intervalos: [faixa('12:00', '13:00'), faixa('12:30', '14:00')],
          }),
        }),
      ).rejects.toBeInstanceOf(DadosProfissionalInvalidosError);

      // Faixas contíguas (12:00 é borda, não sobreposição); intervalo 11:30-12:30 atravessa a borda.
      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '2',
        entrada: dia({
          faixas: [faixa('09:00', '12:00'), faixa('12:00', '18:00')],
          intervalos: [faixa('11:30', '12:30')],
        }),
      });
      const gravado = await jornadaDireta(PROF_A, 2);
      expect(gravado.faixas).toEqual([
        [540, 720],
        [720, 1080],
      ]);
      expect(gravado.intervalos).toEqual([[690, 750]]);
    });

    it('vão entre faixas: intervalo que cai no vão é 400', async () => {
      await expect(
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A,
          diaSemana: '3',
          entrada: dia({
            faixas: [faixa('09:00', '12:00'), faixa('13:00', '18:00')],
            intervalos: [faixa('11:30', '13:30')],
          }),
        }),
      ).rejects.toBeInstanceOf(DadosProfissionalInvalidosError);
    });

    it('reduzir a jornada deixando intervalo de fora responde 400 e não muda nada', async () => {
      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '4',
        entrada: dia({
          faixas: [faixa('09:00', '18:00')],
          intervalos: [faixa('12:00', '13:00')],
        }),
      });
      const antes = await jornadaDireta(PROF_A, 4);
      const erro = await alterarDia
        .executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A,
          diaSemana: '4',
          entrada: dia({ faixas: [faixa('09:00', '11:00')] }),
        })
        .catch((e: unknown) => e);
      expect((erro as DadosProfissionalInvalidosError).erros.map((e) => e.campo)).toContain(
        'faixas',
      );
      expect(await jornadaDireta(PROF_A, 4)).toEqual(antes);
    });

    it('[] limpa a lista; sem mudança mantém os mesmos ids (não regrava)', async () => {
      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '5',
        entrada: dia({ faixas: [faixa('09:00', '12:00')], intervalos: [faixa('10:00', '10:30')] }),
      });
      const antes = await jornadaDireta(PROF_A, 5);
      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '5',
        entrada: dia({ faixas: [faixa('09:00', '12:00')], intervalos: [faixa('10:00', '10:30')] }),
      });
      const depois = await jornadaDireta(PROF_A, 5);
      expect(depois.faixaIds).toEqual(antes.faixaIds);
      expect(depois.intervaloIds).toEqual(antes.intervaloIds);

      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '5',
        entrada: dia({ faixas: [], intervalos: [] }),
      });
      expect(await jornadaDireta(PROF_A, 5)).toMatchObject({ faixas: [], intervalos: [] });
    });

    it('alterar só os intervalos não regrava as faixas (ids das faixas mantidos)', async () => {
      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '6',
        entrada: dia({ faixas: [faixa('09:00', '18:00')] }),
      });
      const antes = await jornadaDireta(PROF_A, 6);
      await alterarDia.executar({
        barbeariaId: BARBEARIA_A,
        profissionalId: PROF_A,
        diaSemana: '6',
        entrada: dia({ intervalos: [faixa('12:00', '13:00')] }),
      });
      const depois = await jornadaDireta(PROF_A, 6);
      expect(depois.faixaIds).toEqual(antes.faixaIds);
      expect(depois.intervalos).toEqual([[720, 780]]);
    });

    it('mais de 10 faixas no dia é 400', async () => {
      const onze = Array.from({ length: 11 }, (_, i) =>
        faixa(`${String(i).padStart(2, '0')}:00`, `${String(i).padStart(2, '0')}:30`),
      );
      await expect(
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A2,
          diaSemana: '1',
          entrada: dia({ faixas: onze }),
        }),
      ).rejects.toBeInstanceOf(DadosProfissionalInvalidosError);
    });

    it('PATCHs simultâneos em dias diferentes gravam os dois; no mesmo dia, o estado final é válido', async () => {
      const dias = await Promise.allSettled([
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A2,
          diaSemana: '2',
          entrada: dia({ faixas: [faixa('09:00', '12:00')] }),
        }),
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A2,
          diaSemana: '3',
          entrada: dia({ faixas: [faixa('14:00', '18:00')] }),
        }),
      ]);
      expect(dias.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
      expect((await jornadaDireta(PROF_A2, 2)).faixas).toEqual([[540, 720]]);
      expect((await jornadaDireta(PROF_A2, 3)).faixas).toEqual([[840, 1080]]);

      // Mesmo dia: uma faixa com intervalo válido e outra que deixa o intervalo de fora.
      const mesmoDia = await Promise.allSettled([
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A2,
          diaSemana: '4',
          entrada: dia({
            faixas: [faixa('09:00', '18:00')],
            intervalos: [faixa('12:00', '13:00')],
          }),
        }),
        alterarDia.executar({
          barbeariaId: BARBEARIA_A,
          profissionalId: PROF_A2,
          diaSemana: '4',
          entrada: dia({ faixas: [faixa('14:00', '18:00')] }),
        }),
      ]);
      expect(mesmoDia.some((r) => r.status === 'fulfilled')).toBe(true);
      const final = await jornadaDireta(PROF_A2, 4);
      for (const [i, f] of final.intervalos) {
        expect(final.faixas.some(([fi, ff]) => fi! <= i! && f! <= ff!)).toBe(true);
      }
    });
  });

  describe('exceções: folgas, ausências e bloqueios', () => {
    it('folga em 2027-01-10 (domingo) com jornada de domingo: zera o dia, e a regra fica listada', async () => {
      await jornadaCheia(BARBEARIA_A, PROF_A);
      const antes = await disponibilidade.executar({
        barbeariaId: BARBEARIA_A,
        papel: 'administrador',
        profissionalId: PROF_A,
        data: DOMINGO_2027_01_10,
        dias: '1',
      });
      expect(antes.dias[0]!.janelas).toHaveLength(1);
      await folgas.criar(alvo(BARBEARIA_A, PROF_A), { data: DOMINGO_2027_01_10 });
      const depois = await disponibilidade.executar({
        barbeariaId: BARBEARIA_A,
        papel: 'administrador',
        profissionalId: PROF_A,
        data: DOMINGO_2027_01_10,
        dias: '1',
      });
      expect(depois.dias[0]!.janelas).toEqual([]);
    });

    it('folga repetida é FolgaRepetidaError (409 no HTTP)', async () => {
      await folgas.criar(alvo(BARBEARIA_A, PROF_A2), { data: '2027-09-01' });
      await expect(
        folgas.criar(alvo(BARBEARIA_A, PROF_A2), { data: '2027-09-01' }),
      ).rejects.toBeInstanceOf(FolgaRepetidaError);
    });

    it('folga repetida concorrente: exatamente uma grava e a outra é FolgaRepetidaError', async () => {
      const r = await Promise.allSettled([
        folgas.criar(alvo(BARBEARIA_A, PROF_A2), { data: '2027-10-10' }),
        folgas.criar(alvo(BARBEARIA_A, PROF_A2), { data: '2027-10-10' }),
      ]);
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      const rejeitada = r.find((x) => x.status === 'rejected') as PromiseRejectedResult;
      expect(rejeitada.reason).toBeInstanceOf(FolgaRepetidaError);
    });

    it('alterar folga para uma data que já tem folga também é FolgaRepetidaError', async () => {
      const a = await folgas.criar(alvo(BARBEARIA_A, PROF_A2), { data: '2027-11-01' });
      await folgas.criar(alvo(BARBEARIA_A, PROF_A2), { data: '2027-11-02' });
      await expect(
        folgas.alterar(alvo(BARBEARIA_A, PROF_A2), a.id, { data: '2027-11-02' }),
      ).rejects.toBeInstanceOf(FolgaRepetidaError);
    });

    it('ausência que começa antes e termina depois da janela zera a janela; fora dela, volta', async () => {
      await jornadaCheia(BARBEARIA_A, PROF_A2);
      await ausencias.criar(alvo(BARBEARIA_A, PROF_A2), {
        tipo: 'ferias',
        dataInicio: '2027-01-08',
        dataFim: '2027-01-12',
      });
      const dentro = await disponibilidade.executar({
        barbeariaId: BARBEARIA_A,
        papel: 'administrador',
        profissionalId: PROF_A2,
        data: '2027-01-10',
        dias: '1',
      });
      expect(dentro.dias[0]!.janelas).toEqual([]);
      const depois = await disponibilidade.executar({
        barbeariaId: BARBEARIA_A,
        papel: 'administrador',
        profissionalId: PROF_A2,
        data: '2027-01-13',
        dias: '1',
      });
      expect(depois.dias[0]!.janelas).toHaveLength(1);
    });

    it('remover folga: a regra some do cálculo e o dia volta a ter janela', async () => {
      await jornadaCheia(BARBEARIA_A, PROF_A);
      const criada = await folgas.criar(alvo(BARBEARIA_A, PROF_A), { data: '2027-12-06' });
      await folgas.remover(alvo(BARBEARIA_A, PROF_A), criada.id);
      const r = await disponibilidade.executar({
        barbeariaId: BARBEARIA_A,
        papel: 'administrador',
        profissionalId: PROF_A,
        data: '2027-12-06',
        dias: '1',
      });
      expect(r.dias[0]!.janelas).toHaveLength(1);
    });

    it('bloqueio fora da jornada e bloqueio sobre ausência são aceitos (P7)', async () => {
      await jornadaCheia(BARBEARIA_A, PROF_A);
      await bloqueios.criar(alvo(BARBEARIA_A, PROF_A), {
        data: '2027-03-03',
        inicio: '07:00',
        fim: '08:00',
        motivo: null,
      });
      await ausencias.criar(alvo(BARBEARIA_A, PROF_A), {
        tipo: 'ferias',
        dataInicio: '2027-03-03',
        dataFim: '2027-03-03',
      });
      await bloqueios.criar(alvo(BARBEARIA_A, PROF_A), {
        data: '2027-03-03',
        inicio: '10:00',
        fim: '11:00',
        motivo: 'Dado fictício',
      });
      const r = await disponibilidade.executar({
        barbeariaId: BARBEARIA_A,
        papel: 'administrador',
        profissionalId: PROF_A,
        data: '2027-03-03',
        dias: '1',
      });
      expect(r.dias[0]!.janelas).toEqual([]);
    });

    it('PATCH parcial valida o estado resultante; sem mudança mantém atualizadoEm', async () => {
      const b = await bloqueios.criar(alvo(BARBEARIA_A, PROF_A), {
        data: '2027-04-04',
        inicio: '09:00',
        fim: '10:00',
        motivo: 'Dado fictício',
      });
      // Só o fim: o início vem do estado salvo; início depois do fim é 400.
      await expect(
        bloqueios.alterar(alvo(BARBEARIA_A, PROF_A), b.id, { inicio: '10:30' }),
      ).rejects.toBeInstanceOf(DadosProfissionalInvalidosError);
      const mesmo = await bloqueios.alterar(alvo(BARBEARIA_A, PROF_A), b.id, {
        inicio: '09:00',
        fim: '10:00',
        data: '2027-04-04',
      });
      expect(mesmo.atualizadoEm).toEqual(b.atualizadoEm);

      relogio.definir(T1);
      const mudou = await bloqueios.alterar(alvo(BARBEARIA_A, PROF_A), b.id, { fim: '11:00' });
      expect(mudou.fim).toBe('11:00');
      expect(mudou.motivo).toBe('Dado fictício');
      expect(mudou.atualizadoEm).toEqual(T1);
      relogio.definir(T0);
    });

    it('motivo de 1 a 200 caracteres: 201 é 400', async () => {
      await expect(
        ausencias.criar(alvo(BARBEARIA_A, PROF_A), {
          tipo: 'ausencia',
          dataInicio: '2027-05-01',
          dataFim: '2027-05-01',
          motivo: 'x'.repeat(201),
        }),
      ).rejects.toBeInstanceOf(DadosProfissionalInvalidosError);
    });
  });

  describe('períodos, ordem e paginação (relógio fixo perto da meia-noite UTC)', () => {
    it('periodo=atuais/passados/todos dependem de hoje no fuso da barbearia (America/Sao_Paulo)', async () => {
      const prof = await novoProfissional(BARBEARIA_A, 'Periodos Ficticia');
      const relogioDia = new RelogioFixo(new Date('2026-12-23T02:30:00.000Z')); // 22/12 23:30 em SP
      const gerir = new GerirFolgas(
        executor,
        new RepositorioProfissionalPostgres(),
        new RepositorioFolgasPostgres(),
        relogioDia,
        new ConsultarFusoDaBarbearia(new FusoDaBarbeariaDoBanco()),
        publicador,
        semAgendamentos,
      );
      for (const data of ['2026-12-21', '2026-12-22', '2026-12-23', '2027-01-10']) {
        await gerir.criar(alvo(BARBEARIA_A, prof), { data });
      }
      const datas = async (p: 'atuais' | 'passados' | 'todos') =>
        (await gerir.listar(alvo(BARBEARIA_A, prof), pagina(p))).itens.map((i) => i.data);
      expect(await datas('atuais')).toEqual(['2026-12-22', '2026-12-23', '2027-01-10']);
      expect(await datas('passados')).toEqual(['2026-12-21']);
      expect(await datas('todos')).toEqual([
        '2027-01-10',
        '2026-12-23',
        '2026-12-22',
        '2026-12-21',
      ]);

      // Depois de 03:00 UTC é 23/12 em São Paulo: 22/12 vira passado.
      relogioDia.definir(new Date('2026-12-23T03:30:00.000Z'));
      expect(await datas('atuais')).toEqual(['2026-12-23', '2027-01-10']);
      expect(await datas('passados')).toEqual(['2026-12-22', '2026-12-21']);
    });

    it('ausência entra em "atuais" enquanto a data final for hoje ou depois', async () => {
      const relogioDia = new RelogioFixo(new Date('2026-12-23T02:30:00.000Z'));
      const gerir = new GerirAusencias(
        executor,
        new RepositorioProfissionalPostgres(),
        new RepositorioAusenciasPostgres(),
        relogioDia,
        new ConsultarFusoDaBarbearia(new FusoDaBarbeariaDoBanco()),
        publicador,
        semAgendamentos,
      );
      const prof = await novoProfissional(BARBEARIA_A, 'Ausencia Periodo Ficticia');
      await gerir.criar(alvo(BARBEARIA_A, prof), {
        tipo: 'ferias',
        dataInicio: '2026-12-20',
        dataFim: '2026-12-22',
      });
      const atuais = async () =>
        (await gerir.listar(alvo(BARBEARIA_A, prof), pagina('atuais'))).itens;
      expect(await atuais()).toHaveLength(1);
      relogioDia.definir(new Date('2026-12-23T03:30:00.000Z'));
      expect(await atuais()).toHaveLength(0);
      const passadas = await gerir.listar(alvo(BARBEARIA_A, prof), pagina('passados'));
      expect(passadas.itens.map((x) => x.dataFim)).toEqual(['2026-12-22']);
    });

    it('paginação: 25 folgas em páginas de 10 dão 10, 10 e 5, com total 25', async () => {
      const profissional = await novoProfissional(BARBEARIA_A, 'Paginada Ficticia');
      for (let i = 0; i < 25; i++) {
        const data = `2028-01-${String(i + 1).padStart(2, '0')}`;
        await folgas.criar(alvo(BARBEARIA_A, profissional), { data });
      }
      const paginas = [1, 2, 3];
      const tamanhos: number[] = [];
      for (const p of paginas) {
        const r = await folgas.listar(alvo(BARBEARIA_A, profissional), pagina('todos', 10, p));
        tamanhos.push(r.itens.length);
        expect(r.total).toBe(25);
      }
      expect(tamanhos).toEqual([10, 10, 5]);
    });
  });

  describe('fuso da barbearia e horário de verão (via caso de uso)', () => {
    it('a resposta traz o fuso lido da barbearia (New_York) e os instantes de início e fim de horário de verão', async () => {
      await alterarDia.executar({
        barbeariaId: BARBEARIA_B,
        profissionalId: PROF_B,
        diaSemana: '0',
        entrada: dia({ faixas: [faixa('01:30', '03:00')] }),
      });
      const r = await disponibilidade.executar({
        barbeariaId: BARBEARIA_B,
        papel: 'cliente',
        profissionalId: PROF_B,
        data: '2027-03-14',
        dias: '1',
      });
      expect(r.fuso).toBe('America/New_York');
      expect(r.dias[0]!.janelas).toEqual([
        {
          inicio: '01:30',
          fim: '03:00',
          inicioEm: new Date('2027-03-14T06:30:00.000Z'),
          fimEm: new Date('2027-03-14T07:00:00.000Z'),
        },
      ]);
    });

    it('fim de horário de verão em New_York (2027-11-07): hora repetida usa a primeira ocorrência', async () => {
      const r = await disponibilidade.executar({
        barbeariaId: BARBEARIA_B,
        papel: 'administrador',
        profissionalId: PROF_B,
        data: '2027-11-07',
        dias: '1',
      });
      expect(r.dias[0]!.janelas[0]).toMatchObject({
        inicio: '01:30',
        fim: '03:00',
        inicioEm: new Date('2027-11-07T05:30:00.000Z'),
      });
    });

    it('Santiago, início de horário de verão (2027-09-05): 00:00 inexistente avança para 01:00', async () => {
      await alterarDia.executar({
        barbeariaId: BARBEARIA_C,
        profissionalId: PROF_C,
        diaSemana: '0',
        entrada: dia({ faixas: [faixa('00:00', '02:00')] }),
      });
      const r = await disponibilidade.executar({
        barbeariaId: BARBEARIA_C,
        papel: 'administrador',
        profissionalId: PROF_C,
        data: '2027-09-05',
        dias: '1',
      });
      expect(r.fuso).toBe('America/Santiago');
      expect(r.dias[0]!.janelas[0]).toMatchObject({
        inicio: '01:00',
        fim: '02:00',
        inicioEm: new Date('2027-09-05T04:00:00.000Z'),
        fimEm: new Date('2027-09-05T05:00:00.000Z'),
      });
    });

    it('a disponibilidade nunca traz motivo, nem o de bloqueio', async () => {
      await bloqueios.criar(alvo(BARBEARIA_B, PROF_B), {
        data: '2027-01-11',
        inicio: '01:30',
        fim: '02:00',
        motivo: 'Motivo sensivel fictício',
      });
      const r = await disponibilidade.executar({
        barbeariaId: BARBEARIA_B,
        papel: 'cliente',
        profissionalId: PROF_B,
        data: '2027-01-11',
        dias: '1',
      });
      expect(JSON.stringify(r)).not.toContain('Motivo sensivel fictício');
    });
  });
  describe('aviso de disponibilidade depois do commit (spec 0013)', () => {
    let prof: string;
    const periodos = () => avisos.map((a) => [a.dataInicio, a.dataFim]);

    beforeAll(async () => {
      prof = await novoProfissional(BARBEARIA_A, 'Avisos Ficticia');
    });

    it('jornada: avisa (qualquer data) só quando muda', async () => {
      const pedido = {
        barbeariaId: BARBEARIA_A,
        profissionalId: prof,
        diaSemana: '1',
        entrada: dia({ faixas: [faixa('09:00', '12:00')] }),
      };
      avisos.length = 0;
      await alterarDia.executar(pedido);
      expect(avisos).toEqual([
        {
          nome: 'DisponibilidadeDoProfissionalAlterada',
          tenantId: BARBEARIA_A,
          profissionalId: prof,
          dataInicio: null,
          dataFim: null,
        },
      ]);
      avisos.length = 0;
      await alterarDia.executar(pedido);
      expect(avisos).toEqual([]);
    });

    it('folga: criar, mudar a data (antiga e nova) e remover; repetida (desfeita) não avisa', async () => {
      avisos.length = 0;
      const folga = await folgas.criar(alvo(BARBEARIA_A, prof), { data: '2028-03-01' });
      expect(periodos()).toEqual([['2028-03-01', '2028-03-01']]);

      avisos.length = 0;
      await expect(
        folgas.criar(alvo(BARBEARIA_A, prof), { data: '2028-03-01' }),
      ).rejects.toBeInstanceOf(FolgaRepetidaError);
      expect(avisos).toEqual([]);

      await folgas.alterar(alvo(BARBEARIA_A, prof), folga.id, { data: '2028-03-02' });
      expect(periodos()).toEqual([
        ['2028-03-01', '2028-03-01'],
        ['2028-03-02', '2028-03-02'],
      ]);

      avisos.length = 0;
      await folgas.alterar(alvo(BARBEARIA_A, prof), folga.id, { data: '2028-03-02' });
      expect(avisos).toEqual([]);
      await folgas.remover(alvo(BARBEARIA_A, prof), folga.id);
      expect(periodos()).toEqual([['2028-03-02', '2028-03-02']]);
    });

    it('ausência cobre o intervalo; mudar só o motivo não avisa', async () => {
      avisos.length = 0;
      const ausencia = await ausencias.criar(alvo(BARBEARIA_A, prof), {
        tipo: 'ferias',
        dataInicio: '2028-04-01',
        dataFim: '2028-04-10',
      });
      expect(periodos()).toEqual([['2028-04-01', '2028-04-10']]);
      avisos.length = 0;
      await ausencias.alterar(alvo(BARBEARIA_A, prof), ausencia.id, { motivo: 'Motivo fictício' });
      expect(avisos).toEqual([]);
    });

    it('bloqueio avisa a data, sem o motivo', async () => {
      avisos.length = 0;
      await bloqueios.criar(alvo(BARBEARIA_A, prof), {
        data: '2028-05-01',
        inicio: '09:00',
        fim: '10:00',
        motivo: 'Motivo sensivel fictício',
      });
      expect(periodos()).toEqual([['2028-05-01', '2028-05-01']]);
      expect(JSON.stringify(avisos)).not.toContain('sensivel');
    });
  });
});
