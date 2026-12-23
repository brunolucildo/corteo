import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import { FiltroRestritoError } from '../application/erros.js';
import { ListarCategorias } from '../application/listar-categorias.js';
import { ListarServicos } from '../application/listar-servicos.js';
import {
  RepositorioCategoria,
  RepositorioServico,
  type ConsultaServicos,
} from '../domain/repositorios.js';
import { RepositorioCategoriaPostgres } from './repositorio-categoria-postgres.js';
import { RepositorioServicoPostgres } from './repositorio-servico-postgres.js';

// Dados FICTÍCIOS. Listagem com busca, estado, filtro e ordenação (spec 0006, fatia 4), no PostgreSQL real.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';

describe('servicos: listagem (busca, estado, filtro, ordenação e paginação) no PostgreSQL real (fatia 4)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let servicos: RepositorioServico;
  let categorias: RepositorioCategoria;
  const relogio = new RelogioFixo();
  let cabelo: string;
  let barba: string;

  async function criarCategoria(barbearia: string, nome: string): Promise<string> {
    const r = await categorias.criar(barbearia, { nome }, relogio.agora());
    if (r.tipo !== 'criada') throw new Error(`setup: categoria "${nome}" não criada`);
    return r.categoria.id;
  }

  async function criarServico(
    barbearia: string,
    categoriaId: string,
    nome: string,
    precoCentavos = 3000,
  ): Promise<string> {
    const r = await servicos.criar(
      barbearia,
      {
        categoriaId,
        nome,
        descricao: null,
        precoCentavos,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
        intervaloInicioMinutos: 15,
      },
      relogio.agora(),
    );
    if (r.tipo !== 'criado') throw new Error(`setup: serviço "${nome}" não criado (${r.tipo})`);
    return r.servico.id;
  }

  /** Lista da barbearia com a consulta dada; a página é a pedida, o total é o do recorte. */
  const listar = (barbearia: string, consulta: ConsultaServicos, papel: Papel = 'cliente') =>
    new ListarServicos(servicos).executar(barbearia, consulta, papel);

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
    const executor = new ExecutorTransacionalPostgres(pool);
    categorias = new RepositorioCategoriaPostgres(executor);
    servicos = new RepositorioServicoPostgres(executor);

    cabelo = await criarCategoria(BARBEARIA_A, 'Cabelo lista');
    barba = await criarCategoria(BARBEARIA_A, 'Barba lista');
    // 30 serviços em três faixas de preço iguais (empates de preço para testar a ordem estável).
    for (let i = 1; i <= 30; i++) {
      const faixa = Math.floor((i - 1) / 10);
      await criarServico(
        BARBEARIA_A,
        cabelo,
        `Lista ${String(i).padStart(2, '0')}`,
        1000 * (faixa + 1),
      );
    }
    await criarServico(BARBEARIA_A, barba, 'Promo 100% off');
    await criarServico(BARBEARIA_A, barba, 'Promo 100 off');
    await criarServico(BARBEARIA_A, barba, 'Promo cem off');
    await criarServico(BARBEARIA_A, barba, 'a_b teste');
    await criarServico(BARBEARIA_A, barba, 'axb teste');
    await criarServico(BARBEARIA_A, barba, 'Café da casa');
    const inativo = await criarServico(BARBEARIA_A, cabelo, 'Lista inativa');
    await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [inativo]);
    await criarServico(BARBEARIA_B, await criarCategoria(BARBEARIA_B, 'Cabelo de B'), 'Lista de B');
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('paginação de 30 serviços: 5 páginas de 7 cobrem todos, sem repetir nem pular', async () => {
    const ids: string[] = [];
    let total = 0;
    for (let pagina = 1; pagina <= 5; pagina++) {
      const r = await listar(BARBEARIA_A, {
        pagina,
        tamanho: 7,
        busca: 'Lista ',
        ordenacao: { campo: 'nome', direcao: 'asc' },
        estado: 'ativos',
      });
      total = r.total;
      ids.push(...r.itens.map((i) => i.id));
    }
    expect(total).toBe(30);
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
  });

  it('empate de preço: a ordenação por preço é estável entre páginas (desempate por id)', async () => {
    for (const direcao of ['asc', 'desc'] as const) {
      const tudo = await listar(BARBEARIA_A, {
        pagina: 1,
        tamanho: 100,
        busca: 'Lista ',
        ordenacao: { campo: 'precoCentavos', direcao },
        estado: 'ativos',
      });
      const porPaginas: string[] = [];
      for (let pagina = 1; pagina <= 5; pagina++) {
        const r = await listar(BARBEARIA_A, {
          pagina,
          tamanho: 7,
          busca: 'Lista ',
          ordenacao: { campo: 'precoCentavos', direcao },
          estado: 'ativos',
        });
        porPaginas.push(...r.itens.map((i) => i.id));
      }
      expect(porPaginas, direcao).toEqual(tudo.itens.map((i) => i.id));
      const precos = tudo.itens.map((i) => i.precoCentavos);
      const esperado = [...precos].sort((a, b) => (direcao === 'asc' ? a - b : b - a));
      expect(precos, direcao).toEqual(esperado);
    }
  });

  it('busca trata % e _ como texto literal', async () => {
    const porcento = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: '100%',
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(porcento.itens.map((i) => i.nome)).toEqual(['Promo 100% off']);

    const sublinhado = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: 'a_b',
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(sublinhado.itens.map((i) => i.nome)).toEqual(['a_b teste']);
  });

  it('busca ignora maiúsculas e não ignora acentos (premissa P7)', async () => {
    const caixa = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: 'PROMO',
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(caixa.total).toBe(3);

    const comAcento = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: 'CAFÉ',
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(comAcento.total).toBe(1);

    const semAcento = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: 'cafe',
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(semAcento.total).toBe(0);
  });

  it('ordem por nome segue o pt-BR do banco (ICU) nos resultados de busca', async () => {
    const r = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: 'Promo',
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    const nomes = r.itens.map((i) => i.nome);
    const naOrdemDoBanco = await ambiente.poolAdmin.query<{ nome: string }>(
      `select nome from servico where tenant_id = $1 and ativo and lower(nome) like '%promo%'
        order by nome collate "pt-BR-x-icu", id`,
      [BARBEARIA_A],
    );
    expect(nomes).toEqual(naOrdemDoBanco.rows.map((l) => l.nome));
  });

  it('filtro por categoria restringe o recorte; busca de outra categoria retorna vazio', async () => {
    const naBarba = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      busca: 'Lista',
      categoriaId: barba,
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(naBarba.total).toBe(0);

    const naCabelo = await listar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
      categoriaId: cabelo,
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(naCabelo.total).toBe(30);
  });

  it('estado diferente de ativos é recusado para quem não é administrador; o administrador vê os inativos', async () => {
    await expect(
      listar(BARBEARIA_A, {
        pagina: 1,
        tamanho: 100,
        ordenacao: { campo: 'nome', direcao: 'asc' },
        estado: 'inativos',
      }),
    ).rejects.toBeInstanceOf(FiltroRestritoError);

    const admin = await listar(
      BARBEARIA_A,
      {
        pagina: 1,
        tamanho: 100,
        busca: 'Lista inativa',
        ordenacao: { campo: 'nome', direcao: 'asc' },
        estado: 'inativos',
      },
      'administrador',
    );
    expect(admin.itens.map((i) => i.nome)).toEqual(['Lista inativa']);
  });

  it('categorias: estado diferente de ativos é recusado para cliente; a listagem é isolada por barbearia', async () => {
    await expect(
      new ListarCategorias(categorias).executar(
        BARBEARIA_A,
        { pagina: 1, tamanho: 100, ordenacao: { campo: 'nome', direcao: 'asc' }, estado: 'todos' },
        'cliente',
      ),
    ).rejects.toBeInstanceOf(FiltroRestritoError);

    const daB = await listar(BARBEARIA_B, {
      pagina: 1,
      tamanho: 100,
      ordenacao: { campo: 'nome', direcao: 'asc' },
      estado: 'ativos',
    });
    expect(daB.itens.map((i) => i.nome)).toEqual(['Lista de B']);
  });
});
