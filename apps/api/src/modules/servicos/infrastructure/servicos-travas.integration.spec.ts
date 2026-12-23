import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { AlterarCategoria } from '../application/alterar-categoria.js';
import { AlterarServico } from '../application/alterar-servico.js';
import {
  CategoriaComServicosAtivosError,
  CategoriaInativaError,
  DadosCatalogoInvalidosError,
} from '../application/erros.js';
import {
  AlteracaoCategoria,
  AlteracaoServico,
  RepositorioCategoria,
  RepositorioServico,
} from '../domain/repositorios.js';
import type { EntradaAlteracaoServico } from '../domain/servico.js';
import {
  AlteracaoCategoriaPostgres,
  RepositorioCategoriaPostgres,
} from './repositorio-categoria-postgres.js';
import {
  AlteracaoServicoPostgres,
  RepositorioServicoPostgres,
} from './repositorio-servico-postgres.js';

// Prova DETERMINÍSTICA das travas (spec 0006, fatias 2 e 3). Uma conexão própria (papel corteo_app) segura
// a trava; a operação concorrente do caso de uso tem que aparecer esperando em pg_stat_activity e só
// resolver depois do COMMIT, com o resultado correto. Dados FICTÍCIOS.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const PRAZO_ESPERA_MS = 10_000;
const PRAZO_RESULTADO_MS = 10_000;

function alteracao(parcial: Partial<Record<keyof EntradaAlteracaoServico, unknown>>) {
  const entrada: EntradaAlteracaoServico = {
    categoriaId: undefined,
    nome: undefined,
    descricao: undefined,
    precoCentavos: undefined,
    duracaoMinutos: undefined,
    tempoAdicionalMinutos: undefined,
    ativo: undefined,
    ...parcial,
  };
  return entrada;
}

/** Espera até `fn` devolver verdadeiro (consulta, não tempo fixo), ou falha no prazo. */
async function esperarAte(fn: () => Promise<boolean>, mensagem: string): Promise<void> {
  const fim = Date.now() + PRAZO_ESPERA_MS;
  while (Date.now() < fim) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`prazo estourado: ${mensagem}`);
}

describe('servicos: travas que serializam criação, reativação, movimento e desativação (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  /** Monitor do pg_stat_activity: o papel administrativo não vê o SQL das sessões do papel da aplicação. */
  let monitor: pg.Pool;
  let categorias: RepositorioCategoria;
  let servicos: RepositorioServico;
  let alteracaoCategorias: AlteracaoCategoria;
  let alteracaoServicos: AlteracaoServico;
  const relogio = new RelogioFixo();

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC')`,
      [BARBEARIA_A],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    monitor = new pg.Pool({ connectionString: ambiente.urlSuper, max: 1 });
    const executor = new ExecutorTransacionalPostgres(pool);
    categorias = new RepositorioCategoriaPostgres(executor);
    servicos = new RepositorioServicoPostgres(executor);
    alteracaoCategorias = new AlteracaoCategoriaPostgres(executor);
    alteracaoServicos = new AlteracaoServicoPostgres(executor);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await monitor?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  async function criarCategoria(nome: string): Promise<string> {
    const r = await categorias.criar(BARBEARIA_A, { nome }, relogio.agora());
    if (r.tipo !== 'criada') throw new Error(`setup: categoria "${nome}" (${r.tipo})`);
    return r.categoria.id;
  }

  async function criarServico(categoriaId: string, nome: string): Promise<string> {
    const r = await servicos.criar(
      BARBEARIA_A,
      {
        categoriaId,
        nome,
        descricao: null,
        precoCentavos: 1000,
        duracaoMinutos: 10,
        tempoAdicionalMinutos: 0,
        intervaloInicioMinutos: 15,
      },
      relogio.agora(),
    );
    if (r.tipo !== 'criado') throw new Error(`setup: serviço "${nome}" (${r.tipo})`);
    return r.servico.id;
  }

  /** Conexão própria com o tenant da barbearia, para segurar a trava numa transação aberta. */
  async function abrirTransacao(): Promise<pg.Client> {
    const cliente = new pg.Client({ connectionString: ambiente.urlApp });
    await cliente.connect();
    await cliente.query('begin');
    await cliente.query("select set_config('app.tenant_id', $1, true)", [BARBEARIA_A]);
    return cliente;
  }

  /** Espera a operação aparecer bloqueada por trava (pg_stat_activity), identificada pelo SQL dela. */
  async function esperarBloqueada(trecho: string): Promise<void> {
    await esperarAte(async () => {
      const r = await monitor.query<{ n: number }>(
        `select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'
            and query ilike $1`,
        [`%${trecho}%`],
      );
      return (r.rows[0]?.n ?? 0) >= 1;
    }, `operação com "${trecho}" não ficou esperando trava`);
  }

  /** Verdadeiro se a promessa já resolveu (ou falhou), sem bloquear. */
  function acompanhar<T>(promessa: Promise<T>): {
    settled: () => boolean;
    valor: () => Promise<T>;
  } {
    let fechada = false;
    promessa.then(
      () => (fechada = true),
      () => (fechada = true),
    );
    return { settled: () => fechada, valor: () => promessa };
  }

  async function comPrazo<T>(promessa: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const limite = new Promise<never>((_, rejeita) => {
      timer = setTimeout(
        () => rejeita(new Error('prazo do resultado estourado')),
        PRAZO_RESULTADO_MS,
      );
    });
    try {
      return await Promise.race([promessa, limite]);
    } finally {
      clearTimeout(timer);
    }
  }

  it('desativação em andamento segura a categoria: criar serviço espera e, após o COMMIT, recebe categoria inválida', async () => {
    const cat = await criarCategoria('Trava criar vs desativar');
    const seguradora = await abrirTransacao();
    try {
      // Desativação em andamento: FOR NO KEY UPDATE na categoria (mesma trava de AlterarCategoria).
      await seguradora.query('select id from categoria_servico where id = $1 for no key update', [
        cat,
      ]);
      await seguradora.query('update categoria_servico set ativa = false where id = $1', [cat]);

      const op = acompanhar(
        servicos.criar(
          BARBEARIA_A,
          {
            categoriaId: cat,
            nome: 'Criar durante desativacao',
            descricao: null,
            precoCentavos: 1000,
            duracaoMinutos: 10,
            tempoAdicionalMinutos: 0,
            intervaloInicioMinutos: 15,
          },
          relogio.agora(),
        ),
      );
      await esperarBloqueada('for share');
      expect(op.settled(), 'criar não pode resolver enquanto a desativação não commitou').toBe(
        false,
      );

      await seguradora.query('commit');
      await expect(comPrazo(op.valor())).resolves.toEqual({ tipo: 'categoria_invalida' });
    } finally {
      await seguradora.end().catch(() => undefined);
    }
  });

  it('desativação em andamento: reativar serviço espera e, após o COMMIT, recebe categoria inativa', async () => {
    const cat = await criarCategoria('Trava reativar vs desativar');
    const svc = await criarServico(cat, 'Trava reativar svc');
    await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [svc]);
    const seguradora = await abrirTransacao();
    try {
      await seguradora.query('select id from categoria_servico where id = $1 for no key update', [
        cat,
      ]);
      await seguradora.query('update categoria_servico set ativa = false where id = $1', [cat]);

      const op = acompanhar(
        new AlterarServico(alteracaoServicos, relogio).executar(
          BARBEARIA_A,
          svc,
          alteracao({ ativo: true }),
        ),
      );
      await esperarBloqueada('for share');
      expect(op.settled()).toBe(false);

      await seguradora.query('commit');
      await expect(comPrazo(op.valor())).rejects.toBeInstanceOf(CategoriaInativaError);
      expect((await servicos.buscarPorId(BARBEARIA_A, svc))?.ativo).toBe(false);
    } finally {
      await seguradora.end().catch(() => undefined);
    }
  });

  it('desativação em andamento: mover serviço ativo para a categoria espera e, após o COMMIT, é recusado', async () => {
    const origem = await criarCategoria('Trava mover origem');
    const destino = await criarCategoria('Trava mover destino');
    const svc = await criarServico(origem, 'Trava mover svc');
    const seguradora = await abrirTransacao();
    try {
      await seguradora.query('select id from categoria_servico where id = $1 for no key update', [
        destino,
      ]);
      await seguradora.query('update categoria_servico set ativa = false where id = $1', [destino]);

      const op = acompanhar(
        new AlterarServico(alteracaoServicos, relogio).executar(
          BARBEARIA_A,
          svc,
          alteracao({ categoriaId: destino }),
        ),
      );
      await esperarBloqueada('for share');
      expect(op.settled()).toBe(false);

      await seguradora.query('commit');
      await expect(comPrazo(op.valor())).rejects.toBeInstanceOf(DadosCatalogoInvalidosError);
      expect((await servicos.buscarPorId(BARBEARIA_A, svc))?.categoria.id).toBe(origem);
    } finally {
      await seguradora.end().catch(() => undefined);
    }
  });

  it('criação em andamento segura a categoria: desativar espera e, após o COMMIT, é recusado (serviço ativo)', async () => {
    const cat = await criarCategoria('Trava desativar vs criar');
    const seguradora = await abrirTransacao();
    try {
      // Criação em andamento: FOR SHARE na categoria e o serviço já inserido, ainda não commitado.
      await seguradora.query('select id from categoria_servico where id = $1 for share', [cat]);
      await seguradora.query(
        `insert into servico (id, tenant_id, categoria_id, nome, descricao, preco_centavos,
            duracao_minutos, tempo_adicional_minutos, ativo, criado_em, atualizado_em)
          values (gen_random_uuid(), $1, $2, 'Criado em paralelo', null, 1000, 10, 0, true, now(), now())`,
        [BARBEARIA_A, cat],
      );

      const op = acompanhar(
        new AlterarCategoria(alteracaoCategorias, relogio).executar(BARBEARIA_A, cat, {
          ativa: false,
        }),
      );
      await esperarBloqueada('for no key update');
      expect(op.settled()).toBe(false);

      await seguradora.query('commit');
      await expect(comPrazo(op.valor())).rejects.toBeInstanceOf(CategoriaComServicosAtivosError);
      expect((await categorias.buscarPorId(BARBEARIA_A, cat))?.ativa).toBe(true);
    } finally {
      await seguradora.end().catch(() => undefined);
    }
  });
});
