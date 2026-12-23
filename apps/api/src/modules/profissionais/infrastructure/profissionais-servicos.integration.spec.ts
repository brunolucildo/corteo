import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import {
  criarCategoriaFicticia,
  criarServicoFicticio,
  servicosDaBarbeariaComExecutor,
} from '../../../../test/contrato-servicos.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { ServicosDaBarbearia, type ServicoResumido } from '../../servicos/index.js';
import { AlterarProfissional } from '../application/alterar-profissional.js';
import { CriarProfissional } from '../application/criar-profissional.js';
import { DadosProfissionalInvalidosError } from '../application/erros.js';
import { VisaoDeProfissionais } from '../application/visao.js';
import { MENSAGEM_SERVICOS_INVALIDOS, type EntradaProfissional } from '../domain/profissional.js';
import { RepositorioProfissionalPostgres } from './repositorio-profissional-postgres.js';

// Dados FICTÍCIOS. Fatia 3 da spec 0007 em PostgreSQL real: serviços executados e as travas entre marcar
// serviço e desativar serviço. Conexões próprias seguram as travas; o monitor (papel de superusuário do
// contêiner, só para observar) confirma em pg_stat_activity que a operação concorrente está ESPERANDO.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const PRAZO_MS = 10_000;

async function esperarAte(fn: () => Promise<boolean>, mensagem: string): Promise<void> {
  const fim = Date.now() + PRAZO_MS;
  while (Date.now() < fim) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`prazo estourado: ${mensagem}`);
}

/** Pausa de UMA chamada de `travarAtivos`, depois da trava (que segue até o COMMIT do caso de uso). */
interface Pausa {
  chegou: Promise<void>;
  marcarChegada: () => void;
  portao: Promise<void>;
  liberar: () => void;
}

/** Envolve o contrato real do módulo `servicos` e pausa uma chamada de `travarAtivos`. */
class ServicosComPausa extends ServicosDaBarbearia {
  pausa?: Pausa;

  constructor(private readonly real: ServicosDaBarbearia) {
    super();
  }

  travarParaAgendar(tx: Parameters<ServicosDaBarbearia['resumir']>[0], id: string, ids: string[]) {
    return this.real.travarParaAgendar(tx, id, ids);
  }

  lerParaConsulta(tx: Parameters<ServicosDaBarbearia['resumir']>[0], id: string, ids: string[]) {
    return this.real.lerParaConsulta(tx, id, ids);
  }

  override async resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ServicoResumido[]> {
    return this.real.resumir(tx, barbeariaId, ids);
  }

  override async travarAtivos(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<string[]> {
    const travados = await this.real.travarAtivos(tx, barbeariaId, ids);
    const pausa = this.pausa;
    this.pausa = undefined;
    if (pausa) {
      pausa.marcarChegada();
      await pausa.portao;
    }
    return travados;
  }
}

function criarPausa(): Pausa {
  let marcarChegada!: () => void;
  let liberar!: () => void;
  const chegou = new Promise<void>((r) => {
    marcarChegada = r;
  });
  const portao = new Promise<void>((r) => {
    liberar = r;
  });
  return { chegou, marcarChegada, portao, liberar };
}

/** `EntradaProfissional` exige as três chaves (o controller sempre as passa); o que não é enviado vai `undefined`. */
function entradaDe(
  parcial: Partial<Record<'nomeExibicao' | 'ativo' | 'servicoIds', unknown>>,
): EntradaProfissional {
  return { nomeExibicao: undefined, ativo: undefined, servicoIds: undefined, ...parcial };
}

describe('profissionais: serviços executados e travas com desativação (PostgreSQL real, spec 0007 fatia 3)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let monitor: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let repositorio: RepositorioProfissionalPostgres;
  let servicosDaBarbearia: ServicosComPausa;
  let alterar: AlterarProfissional;
  let criar: CriarProfissional;
  let ator: string;
  let s1: string;
  let s2: string;
  let s3: string;
  let sB: string;
  const relogio = new RelogioFixo();

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 6 });
    monitor = new pg.Pool({ connectionString: ambiente.urlSuper, max: 1 });
    executor = new ExecutorTransacionalPostgres(pool);
    const cA = await criarCategoriaFicticia(ambiente.poolAdmin, BARBEARIA_A, 'Cabelo');
    const cB = await criarCategoriaFicticia(ambiente.poolAdmin, BARBEARIA_B, 'Cabelo B');
    s1 = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_A, cA, 'Corte');
    s2 = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_A, cA, 'Barba');
    s3 = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_A, cA, 'Sobrancelha');
    sB = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_B, cB, 'Corte B');

    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Administradora Ficticia', `ser.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
    );
    ator = r.rows[0]!.id;
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, 'administrador', true, now(), now())`,
      [BARBEARIA_A, ator],
    );

    repositorio = new RepositorioProfissionalPostgres();
    servicosDaBarbearia = new ServicosComPausa(await servicosDaBarbeariaComExecutor(executor));
    const visao = new VisaoDeProfissionais(repositorio, servicosDaBarbearia);
    alterar = new AlterarProfissional(executor, repositorio, servicosDaBarbearia, visao, relogio);
    criar = new CriarProfissional(executor, repositorio, servicosDaBarbearia, visao, relogio);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await monitor?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  /** Conexão do papel da aplicação com o tenant de A, para segurar uma trava numa transação aberta. */
  async function abrirTransacaoA(): Promise<pg.Client> {
    const cliente = new pg.Client({ connectionString: ambiente.urlApp });
    await cliente.connect();
    await cliente.query('begin');
    await cliente.query("select set_config('app.tenant_id', $1, true)", [BARBEARIA_A]);
    return cliente;
  }

  async function esperarBloqueada(trecho: string, quantas = 1): Promise<void> {
    await esperarAte(async () => {
      const r = await monitor.query<{ n: number }>(
        `select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock' and query ilike $1`,
        [`%${trecho}%`],
      );
      return (r.rows[0]?.n ?? 0) >= quantas;
    }, `operação com "${trecho}" não ficou esperando trava`);
  }

  /** Acompanha a promessa sem bloquear: `settled` diz se já resolveu ou falhou. */
  function acompanhar<T>(promessa: Promise<T>) {
    let settled = false;
    const final = promessa.then(
      (valor) => {
        settled = true;
        return { ok: true as const, valor };
      },
      (erro: unknown) => {
        settled = true;
        return { ok: false as const, erro };
      },
    );
    return { settled: () => settled, final };
  }

  async function ligacoes(profissionalId: string): Promise<string[]> {
    const r = await ambiente.poolAdmin.query<{ servico_id: string }>(
      'select servico_id from profissional_servico where profissional_id = $1 order by servico_id',
      [profissionalId],
    );
    return r.rows.map((l) => l.servico_id).sort();
  }

  async function atualizadoEm(profissionalId: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ atualizado_em: Date }>(
      'select atualizado_em from profissional where id = $1',
      [profissionalId],
    );
    return r.rows[0]!.atualizado_em.getTime();
  }

  async function novoProfissional(nome: string, servicoIds: string[] = []): Promise<string> {
    return (await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: nome, servicoIds }))).id;
  }

  const pedido = (id: string, servicoIds: string[]) => ({
    barbeariaId: BARBEARIA_A,
    atorContaId: ator,
    id,
    entrada: entradaDe({ servicoIds }),
  });

  it('PATCH com serviço inativo novo, inexistente ou de outra barbearia: 400 com a mesma mensagem e nada persiste', async () => {
    const id = await novoProfissional('Estavel', [s1]);
    const antes = await atualizadoEm(id);
    await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [s2]);
    for (const novo of [s2, randomUUID(), sB]) {
      const erro = await alterar.executar(pedido(id, [s1, novo])).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(DadosProfissionalInvalidosError);
      expect((erro as DadosProfissionalInvalidosError).erros).toEqual([
        { campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS },
      ]);
    }
    expect(await ligacoes(id)).toEqual([s1].sort());
    expect(await atualizadoEm(id)).toBe(antes);
  });

  it('serviço inativo já marcado pode continuar marcado e pode ser removido; o novo inativo não entra', async () => {
    const id = await novoProfissional('Marcado Inativo', [s1, s3]);
    await ambiente.poolAdmin.query('update servico set ativo = true where id = $1', [s2]);
    await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [s3]);
    // Mantém o inativo já marcado e adiciona um ativo novo: aceito.
    await expect(alterar.executar(pedido(id, [s1, s3, s2]))).resolves.toBeDefined();
    expect(await ligacoes(id)).toEqual([s1, s2, s3].sort());
    // Remove o inativo (sem revalidar): aceito, e a ligação sai.
    await expect(alterar.executar(pedido(id, [s1, s2]))).resolves.toBeDefined();
    expect(await ligacoes(id)).toEqual([s1, s2].sort());
  });

  it('corrida (A): desativar segura a linha do serviço, marcar espera e, após o COMMIT, falha sem persistir', async () => {
    const id = await novoProfissional('Corrida Desativa');
    await ambiente.poolAdmin.query('update servico set ativo = true where id = $1', [s2]);
    const segura = await abrirTransacaoA();
    await segura.query('update servico set ativo = false where id = $1', [s2]);
    const antes = await atualizadoEm(id);
    const marcacao = acompanhar(alterar.executar(pedido(id, [s2])));
    await esperarBloqueada('for share');
    expect(marcacao.settled()).toBe(false);
    await segura.query('commit');
    await segura.end();
    const resultado = await marcacao.final;
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.erro).toBeInstanceOf(DadosProfissionalInvalidosError);
    expect(await ligacoes(id)).toEqual([]);
    expect(await atualizadoEm(id)).toBe(antes);
  });

  it('corrida (B): marcar segura o serviço, desativar espera; após o COMMIT da marcação, a desativação conclui e a ligação fica', async () => {
    const id = await novoProfissional('Corrida Marca');
    await ambiente.poolAdmin.query('update servico set ativo = true where id = $1', [s3]);
    const pausa = criarPausa();
    servicosDaBarbearia.pausa = pausa;
    const marcacao = acompanhar(alterar.executar(pedido(id, [s3])));
    // A marcação já travou o serviço (FOR SHARE) e está parada antes do COMMIT.
    await pausa.chegou;

    const desativacao = pool.connect().then(async (cliente) => {
      try {
        await cliente.query('begin');
        await cliente.query("select set_config('app.tenant_id', $1, true)", [BARBEARIA_A]);
        await cliente.query('update servico set ativo = false where id = $1', [s3]);
        await cliente.query('commit');
      } catch (erro) {
        await cliente.query('rollback').catch(() => undefined);
        throw erro;
      } finally {
        cliente.release();
      }
    });
    await esperarBloqueada('update servico');
    expect(marcacao.settled()).toBe(false);
    pausa.liberar();
    const resultado = await marcacao.final;
    expect(resultado.ok).toBe(true);
    await expect(desativacao).resolves.toBeUndefined();
    expect(await ligacoes(id)).toEqual([s3]);
    const ativo = await ambiente.poolAdmin.query('select ativo from servico where id = $1', [s3]);
    expect(ativo.rows[0]).toEqual({ ativo: false });
  });

  it('dois PATCH de serviços do mesmo profissional são serializados: o resultado é um dos dois, sem mistura', async () => {
    const id = await novoProfissional('Serializado');
    await ambiente.poolAdmin.query('update servico set ativo = true where id in ($1, $2)', [
      s1,
      s2,
    ]);
    const segura = await abrirTransacaoA();
    await segura.query('select 1 from profissional where id = $1 for no key update', [id]);
    const primeiro = acompanhar(alterar.executar(pedido(id, [s1])));
    const segundo = acompanhar(alterar.executar(pedido(id, [s2])));
    await esperarBloqueada('for no key update', 2);
    expect(primeiro.settled() || segundo.settled()).toBe(false);
    await segura.query('commit');
    await segura.end();
    const [a, b] = await Promise.all([primeiro.final, segundo.final]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const final = await ligacoes(id);
    expect([[s1], [s2]]).toContainEqual(final);
  });
});
