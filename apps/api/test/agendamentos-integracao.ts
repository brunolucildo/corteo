// Montagem dos testes de integração de `agendamentos` (spec 0011): o módulo Nest REAL (mesmos
// provedores da API), com PostgreSQL real pelo papel da aplicação (`corteo_app`). Só o relógio e o
// publicador de eventos são controlados. Dados FICTÍCIOS.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import pg from 'pg';
import { AgendamentosAfetadosModule } from '../src/modules/agendamentos/agendamentos-afetados.module.js';
import { AgendamentosModule } from '../src/modules/agendamentos/agendamentos.module.js';
import { CancelarAgendamento } from '../src/modules/agendamentos/application/cancelar-agendamento.js';
import { ConsultarHorarios } from '../src/modules/agendamentos/application/consultar-horarios.js';
import {
  ConsultarAgendamento,
  ListarAgendamentos,
} from '../src/modules/agendamentos/application/consultar-agendamentos.js';
import { CriarAgendamento } from '../src/modules/agendamentos/application/criar-agendamento.js';
import { RepositorioAgendamento } from '../src/modules/agendamentos/application/portas.js';
import { RepositorioAgendamentoPostgres } from '../src/modules/agendamentos/infrastructure/repositorio-agendamento-postgres.js';
import type { EntradaAgendamento } from '../src/modules/agendamentos/domain/agendamento.js';
import type { EventoDominio } from '../src/shared/eventos.js';
import { PublicadorEventos } from '../src/shared/eventos.js';
import { ExecutorTransacional } from '../src/shared/executor-transacional.js';
import { ExecutorTransacionalPostgres } from '../src/infrastructure/executor-transacional-postgres.js';
import { LimiteRequisicoesPostgres } from '../src/infrastructure/limite-requisicoes-postgres.js';
import { LimiteRequisicoes } from '../src/shared/limite-requisicoes.js';
import { TrabalhoSegundoPlanoEmProcesso } from '../src/infrastructure/trabalho-segundo-plano-em-processo.js';
import { TrabalhoSegundoPlano } from '../src/shared/trabalho-segundo-plano.js';
import { Relogio } from '../src/shared/relogio.js';
import type { AmbienteBanco } from './ambiente-banco.js';
import { RelogioFixo } from './relogio-fixo.js';

export const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
export const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
/** Segunda-feira, 2027-01-11, 10:00 em São Paulo (13:00Z). */
export const AGORA = new Date('2026-12-22T12:00:00.000Z');
export const SEGUNDA_10H_SP = new Date('2027-01-11T13:00:00.000Z');

/** Publicador que só guarda o que foi publicado (a entrega real é da 0020). */
export class PublicadorGravado extends PublicadorEventos {
  readonly eventos: EventoDominio[] = [];

  assinar(): void {
    return undefined;
  }

  publicar<E extends EventoDominio>(evento: E): Promise<void> {
    this.eventos.push(evento);
    return Promise.resolve();
  }
}

export interface Montagem {
  pool: pg.Pool;
  /** Para os casos de uso sem atalho próprio. */
  modulo: TestingModule;
  executor: ExecutorTransacional;
  relogio: RelogioFixo;
  publicador: PublicadorGravado;
  repositorio: RepositorioAgendamento;
  criar: CriarAgendamento;
  cancelar: CancelarAgendamento;
  consultar: ConsultarAgendamento;
  listar: ListarAgendamentos;
  horarios: ConsultarHorarios;
  fechar(): Promise<void>;
}

interface OpcoesMontagem {
  /** Troca o repositório real (ex.: para forçar falha no último passo). */
  repositorio?: (real: RepositorioAgendamentoPostgres) => RepositorioAgendamento;
}

function recursosDeTeste(
  executor: ExecutorTransacional,
  relogio: Relogio,
  publicador: PublicadorEventos,
) {
  @Global()
  @Module({
    providers: [
      { provide: ExecutorTransacional, useValue: executor },
      { provide: Relogio, useValue: relogio },
      { provide: PublicadorEventos, useValue: publicador },
      { provide: TrabalhoSegundoPlano, useValue: new TrabalhoSegundoPlanoEmProcesso() },
      // Adaptador real; o segredo é fictício (o módulo de identidade o exige na composição).
      {
        provide: LimiteRequisicoes,
        useValue: new LimiteRequisicoesPostgres(executor, 'segredo-de-teste-ficticio'),
      },
    ],
    exports: [
      ExecutorTransacional,
      Relogio,
      PublicadorEventos,
      LimiteRequisicoes,
      TrabalhoSegundoPlano,
    ],
  })
  class RecursosDeTeste {}
  return RecursosDeTeste;
}

/** Módulo real com o papel da aplicação. Cada arquivo de teste chama uma vez em `beforeAll`. */
export async function montar(
  ambiente: AmbienteBanco,
  opcoes: OpcoesMontagem = {},
): Promise<Montagem> {
  const pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 8 });
  const executor = new ExecutorTransacionalPostgres(pool);
  const relogio = new RelogioFixo(AGORA);
  const publicador = new PublicadorGravado();
  const repositorio = opcoes.repositorio?.(new RepositorioAgendamentoPostgres());

  let construtor = Test.createTestingModule({
    imports: [
      recursosDeTeste(executor, relogio, publicador),
      AgendamentosAfetadosModule,
      AgendamentosModule,
    ],
  });
  if (repositorio) {
    construtor = construtor.overrideProvider(RepositorioAgendamento).useValue(repositorio);
  }
  const modulo = await construtor.compile();
  return {
    pool,
    modulo,
    executor,
    relogio,
    publicador,
    repositorio: modulo.get(RepositorioAgendamento, { strict: false }),
    criar: modulo.get(CriarAgendamento, { strict: false }),
    cancelar: modulo.get(CancelarAgendamento, { strict: false }),
    consultar: modulo.get(ConsultarAgendamento, { strict: false }),
    listar: modulo.get(ListarAgendamentos, { strict: false }),
    horarios: modulo.get(ConsultarHorarios, { strict: false }),
    async fechar() {
      await modulo.close();
      await pool.end();
    },
  };
}

/** Pedido completo (o controller sempre passa as seis chaves). */
export function pedido(
  parcial: Partial<Record<keyof EntradaAgendamento, unknown>>,
): EntradaAgendamento {
  return {
    clienteId: undefined,
    profissionalId: undefined,
    servicoIds: undefined,
    inicio: undefined,
    observacoes: undefined,
    chave: undefined,
    ...parcial,
  };
}

/** SQLSTATE na cadeia de `cause` (o Drizzle embrulha o erro do driver). */
export function codigoDoErro(erro: unknown): string | undefined {
  let atual: unknown = erro;
  for (let p = 0; p < 6 && typeof atual === 'object' && atual; p++) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) return codigo;
    atual = (atual as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Restrição violada na cadeia de `cause`. */
export function restricaoDoErro(erro: unknown): string | undefined {
  let atual: unknown = erro;
  for (let p = 0; p < 6 && typeof atual === 'object' && atual; p++) {
    const restricao = (atual as { constraint?: unknown }).constraint;
    if (typeof restricao === 'string') return restricao;
    atual = (atual as { cause?: unknown }).cause;
  }
  return undefined;
}

export async function capturarErro(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa;
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava falha, mas a operação foi concluída');
}

/** Espera até haver alguma sessão bloqueada por trava (sem dormir um tempo fixo). */
export async function esperarBloqueio(admin: pg.Pool, minimo = 1): Promise<void> {
  for (let tentativa = 0; tentativa < 400; tentativa++) {
    const r = await admin.query<{ n: string }>(
      'select count(*)::text as n from pg_locks where not granted',
    );
    if (Number(r.rows[0]?.n ?? 0) >= minimo) return;
    await new Promise((resolver) => setTimeout(resolver, 25));
  }
  throw new Error('nenhuma sessão ficou bloqueada a tempo');
}

/** Espera até uma promessa ter terminado (true) ou o prazo passar (false). */
export async function terminouEm(promessa: Promise<unknown>, ms: number): Promise<boolean> {
  let terminou = false;
  void promessa.finally(() => {
    terminou = true;
  });
  await new Promise((resolver) => setTimeout(resolver, ms));
  return terminou;
}

/** Papel da aplicação dentro de uma barbearia, em transação própria (com ROLLBACK se falhar). */
export async function comoAplicacao<T>(
  pool: pg.Pool,
  barbearia: string,
  trabalho: (cliente: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    await cliente.query("select set_config('app.tenant_id', $1, true)", [barbearia]);
    const resultado = await trabalho(cliente);
    await cliente.query('commit');
    return resultado;
  } catch (erro) {
    await cliente.query('rollback').catch(() => undefined);
    throw erro;
  } finally {
    cliente.release();
  }
}

// ---------- Semeadura (papel administrativo: prepara o cenário, nunca exercita o código) ----------

export async function criarBarbearia(
  admin: pg.Pool,
  id: string,
  fuso: string,
  codigo: string,
): Promise<void> {
  await admin.query(
    'insert into barbearia (id, nome, codigo_entrada, fuso_horario) values ($1, $2, $3, $4)',
    [id, `Barbearia ${codigo} Fictícia`, codigo, fuso],
  );
}

export async function criarConta(admin: pg.Pool, nome: string): Promise<string> {
  const r = await admin.query<{ id: string }>(
    'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
    [nome, `${randomUUID()}@exemplo.invalid`, 'hash-ficticio'],
  );
  return r.rows[0]!.id;
}

/** Vínculo da conta com a barbearia (exigido por profissional e cliente ligados à conta). */
export async function vincular(
  admin: pg.Pool,
  barbearia: string,
  conta: string,
  papel: 'administrador' | 'barbeiro' | 'cliente',
): Promise<void> {
  await admin.query(
    `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
     values ($1, $2, $3, true, now(), now())`,
    [barbearia, conta, papel],
  );
}

export async function criarCliente(
  admin: pg.Pool,
  barbearia: string,
  nome: string,
  contaId: string | null = null,
  ativo = true,
): Promise<string> {
  const r = await admin.query<{ id: string }>(
    `insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
     values ($1, $2, $3, $4, now(), now()) returning id`,
    [barbearia, contaId, nome, ativo],
  );
  return r.rows[0]!.id;
}

export async function criarProfissional(
  admin: pg.Pool,
  barbearia: string,
  nome: string,
  contaId: string | null = null,
  ativo = true,
): Promise<string> {
  const r = await admin.query<{ id: string }>(
    `insert into profissional (tenant_id, nome_exibicao, ativo, conta_id, criado_em, atualizado_em)
     values ($1, $2, $3, $4, now(), now()) returning id`,
    [barbearia, nome, ativo, contaId],
  );
  return r.rows[0]!.id;
}

/** Jornada das 08:00 às 20:00 em todos os dias (0 = domingo). */
export async function jornadaCompleta(
  admin: pg.Pool,
  barbearia: string,
  profissional: string,
  inicio = 480,
  fim = 1200,
): Promise<void> {
  for (let dia = 0; dia <= 6; dia++) {
    await admin.query(
      `insert into jornada_faixa (tenant_id, profissional_id, criado_em, dia_semana, inicio_minuto, fim_minuto)
       values ($1, $2, now(), $3, $4, $5)`,
      [barbearia, profissional, dia, inicio, fim],
    );
  }
}

export async function criarCategoria(admin: pg.Pool, barbearia: string): Promise<string> {
  const r = await admin.query<{ id: string }>(
    `insert into categoria_servico (tenant_id, nome, ativa, criado_em, atualizado_em)
     values ($1, 'Cabelo', true, now(), now()) returning id`,
    [barbearia],
  );
  return r.rows[0]!.id;
}

export async function criarServico(
  admin: pg.Pool,
  barbearia: string,
  categoria: string,
  dados: {
    nome: string;
    preco?: number;
    duracao?: number;
    adicional?: number;
    intervalo?: number;
    ativo?: boolean;
  },
): Promise<string> {
  const r = await admin.query<{ id: string }>(
    `insert into servico (tenant_id, categoria_id, nome, preco_centavos, duracao_minutos,
         tempo_adicional_minutos, ativo, intervalo_inicio_minutos, criado_em, atualizado_em)
     values ($1, $2, $3, $4, $5, $6, $7, $8, now(), now()) returning id`,
    [
      barbearia,
      categoria,
      dados.nome,
      dados.preco ?? 5000,
      dados.duracao ?? 30,
      dados.adicional ?? 0,
      dados.ativo ?? true,
      dados.intervalo ?? 15,
    ],
  );
  return r.rows[0]!.id;
}

export async function executarServico(
  admin: pg.Pool,
  barbearia: string,
  profissional: string,
  servico: string,
): Promise<void> {
  await admin.query(
    `insert into profissional_servico (tenant_id, profissional_id, servico_id, criado_em)
     values ($1, $2, $3, now())`,
    [barbearia, profissional, servico],
  );
}

/**
 * Agendamento com status arbitrário, direto no banco (a API não transita para todos os status nesta
 * spec). Ocupa o horário conforme a restrição.
 */
export async function semearAgendamento(
  admin: pg.Pool,
  dados: {
    barbearia: string;
    cliente: string;
    profissional: string;
    inicio: Date;
    fim: Date;
    status: string;
    conta?: string;
  },
): Promise<string> {
  const conta = dados.conta ?? (await criarConta(admin, 'Semeadura'));
  const r = await admin.query<{ id: string }>(
    `insert into agendamento (tenant_id, cliente_id, profissional_id, inicio, fim, status, origem,
         criado_por_conta_id, criado_em, atualizado_em)
     values ($1, $2, $3, $4, $5, $6, 'administrador', $7, now(), now()) returning id`,
    [
      dados.barbearia,
      dados.cliente,
      dados.profissional,
      dados.inicio,
      dados.fim,
      dados.status,
      conta,
    ],
  );
  return r.rows[0]!.id;
}

/** Cenário padrão: uma barbearia (`A`) com profissional, serviço e cliente; uma barbearia `B` à parte. */
export interface Cenario {
  categoriaA: string;
  categoriaB: string;
  profissionalA: string;
  profissionalB: string;
  clienteA: string;
  clienteB: string;
  corteA: string;
  barbaA: string;
  corteB: string;
  contaAdmin: string;
  contaAdminB: string;
  contaClienteA: string;
  contaClienteB: string;
  /** Barbeiro com profissional associado (`profissionalA`). */
  contaBarbeiroA: string;
  /** Barbeiro sem profissional associado: enxerga lista vazia (R11). */
  contaSemProfissional: string;
}

export async function prepararCenario(admin: pg.Pool): Promise<Cenario> {
  await criarBarbearia(admin, BARBEARIA_A, 'America/Sao_Paulo', 'AAAAAAAA');
  await criarBarbearia(admin, BARBEARIA_B, 'America/New_York', 'BBBBBBBB');
  const categoriaA = await criarCategoria(admin, BARBEARIA_A);
  const categoriaB = await criarCategoria(admin, BARBEARIA_B);
  const contaAdmin = await criarConta(admin, 'Admin Ficticio');
  const contaAdminB = await criarConta(admin, 'Admin Ficticio B');
  const contaBarbeiroA = await criarConta(admin, 'Barbeiro Ficticio A');
  const contaSemProfissional = await criarConta(admin, 'Barbeiro Sem Profissional');
  const contaClienteA = await criarConta(admin, 'Cliente Ficticio A');
  const contaClienteB = await criarConta(admin, 'Cliente Ficticio B');
  await vincular(admin, BARBEARIA_A, contaAdmin, 'administrador');
  await vincular(admin, BARBEARIA_B, contaAdminB, 'administrador');
  await vincular(admin, BARBEARIA_A, contaBarbeiroA, 'barbeiro');
  await vincular(admin, BARBEARIA_A, contaSemProfissional, 'barbeiro');
  await vincular(admin, BARBEARIA_A, contaClienteA, 'cliente');
  await vincular(admin, BARBEARIA_B, contaClienteB, 'cliente');
  const profissionalA = await criarProfissional(
    admin,
    BARBEARIA_A,
    'Profissional A',
    contaBarbeiroA,
  );
  const profissionalB = await criarProfissional(admin, BARBEARIA_B, 'Profissional B');
  await jornadaCompleta(admin, BARBEARIA_A, profissionalA);
  await jornadaCompleta(admin, BARBEARIA_B, profissionalB);
  const corteA = await criarServico(admin, BARBEARIA_A, categoriaA, {
    nome: 'Corte',
    duracao: 30,
    preco: 4000,
  });
  const barbaA = await criarServico(admin, BARBEARIA_A, categoriaA, {
    nome: 'Barba',
    duracao: 20,
    preco: 2500,
  });
  const corteB = await criarServico(admin, BARBEARIA_B, categoriaB, {
    nome: 'Corte B',
    duracao: 30,
    preco: 4000,
  });
  await executarServico(admin, BARBEARIA_A, profissionalA, corteA);
  await executarServico(admin, BARBEARIA_A, profissionalA, barbaA);
  await executarServico(admin, BARBEARIA_B, profissionalB, corteB);
  const clienteA = await criarCliente(admin, BARBEARIA_A, 'Cliente A', contaClienteA);
  const clienteB = await criarCliente(admin, BARBEARIA_B, 'Cliente B', contaClienteB);
  return {
    categoriaA,
    categoriaB,
    profissionalA,
    profissionalB,
    clienteA,
    clienteB,
    corteA,
    barbaA,
    corteB,
    contaAdmin,
    contaAdminB,
    contaClienteA,
    contaClienteB,
    contaBarbeiroA,
    contaSemProfissional,
  };
}
