import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { medirVazamento, houveVazamento } from '../../../../test/verificar-isolamento.js';
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { servico } from '../../../infrastructure/esquema/servico.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { ConsultarCategoria } from '../application/consultar-categoria.js';
import { ConsultarServico } from '../application/consultar-servico.js';
import { ItemNaoEncontradoError } from '../application/erros.js';
import { ListarCategorias } from '../application/listar-categorias.js';
import { ListarServicos } from '../application/listar-servicos.js';
import {
  RepositorioCategoria,
  RepositorioServico,
  type ResultadoCriacaoCategoria,
  type ResultadoCriacaoServico,
} from '../domain/repositorios.js';
import { RepositorioCategoriaPostgres } from './repositorio-categoria-postgres.js';
import { RepositorioServicoPostgres } from './repositorio-servico-postgres.js';

// Dados FICTÍCIOS. Três barbearias (A, B, C) em PostgreSQL real, com o papel da aplicação (corteo_app).
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const BARBEARIA_C = '33333333-3333-4333-8333-333333333333';
/** SQLSTATE `insufficient_privilege` (permissão de coluna/tabela negada ou violação de RLS). */
const PRIVILEGIO_INSUFICIENTE = '42501';
/** SQLSTATE `foreign_key_violation`. */
const FK_VIOLADA = '23503';

/** Código SQLSTATE do erro, procurado na cadeia de `cause` (o Drizzle embrulha o erro do driver). */
function codigoDoErro(erro: unknown): string | undefined {
  let atual: unknown = erro;
  for (let p = 0; p < 5 && typeof atual === 'object' && atual; p++) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) return codigo;
    atual = (atual as { cause?: unknown }).cause;
  }
  return undefined;
}

async function capturarErro(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa;
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava falha, mas a operação foi concluída');
}

const ENTRADA_SERVICO = {
  descricao: null,
  precoCentavos: 3000,
  duracaoMinutos: 30,
  tempoAdicionalMinutos: 0,
  intervaloInicioMinutos: 15,
};

describe('servicos: persistência, RLS e regras no PostgreSQL real (spec 0006, fatia 1)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let categorias: RepositorioCategoria;
  let servicos: RepositorioServico;
  const relogio = new RelogioFixo();

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC'),
         ($3, 'Barbearia C Fictícia', 'CCCCCCCC', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B, BARBEARIA_C],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
    executor = new ExecutorTransacionalPostgres(pool);
    categorias = new RepositorioCategoriaPostgres(executor);
    servicos = new RepositorioServicoPostgres(executor);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  /** Categoria ativa, pelo repositório real (resultado tipado: criada ou nome duplicado). */
  async function criarCategoria(
    barbearia: string,
    nome: string,
  ): Promise<ResultadoCriacaoCategoria> {
    return categorias.criar(barbearia, { nome }, relogio.agora());
  }

  /** Serviço ativo, pelo repositório real (criado, nome duplicado ou categoria inválida). */
  async function criarServico(
    barbearia: string,
    categoriaId: string,
    nome: string,
    extra: Partial<typeof ENTRADA_SERVICO> = {},
  ): Promise<ResultadoCriacaoServico> {
    return servicos.criar(
      barbearia,
      { categoriaId, nome, ...ENTRADA_SERVICO, ...extra },
      relogio.agora(),
    );
  }

  /** Preparação pelo papel administrativo (não há caso de uso para desativar nesta fatia). */
  async function desativarComoAdmin(tabela: 'servico' | 'categoria_servico', id: string) {
    const coluna = tabela === 'servico' ? 'ativo' : 'ativa';
    await ambiente.poolAdmin.query(`update ${tabela} set ${coluna} = false where id = $1`, [id]);
  }

  it('o catálogo migrado está limpo: as duas tabelas têm RLS forçada e a política padrão', async () => {
    await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
  });

  it('nenhum dado de uma barbearia aparece na outra, nas duas tabelas (vazamento medido)', async () => {
    const catA = await criarCategoria(BARBEARIA_A, 'Isolamento A');
    const catB = await criarCategoria(BARBEARIA_B, 'Isolamento B');
    expect(catA.tipo).toBe('criada');
    expect(catB.tipo).toBe('criada');
    if (catA.tipo !== 'criada' || catB.tipo !== 'criada') return;
    const svcA = await criarServico(BARBEARIA_A, catA.categoria.id, 'Serviço isolado A');
    const svcB = await criarServico(BARBEARIA_B, catB.categoria.id, 'Serviço isolado B');
    expect(svcA.tipo).toBe('criado');
    expect(svcB.tipo).toBe('criado');

    // A medição só vale se as linhas existem: conta pelo papel administrativo.
    const total = await ambiente.poolAdmin.query<{ n: number }>(
      'select (select count(*) from servico)::int as n',
    );
    expect(total.rows[0]?.n).toBeGreaterThanOrEqual(2);

    for (const tabela of ['categoria_servico', 'servico']) {
      const medido = await medirVazamento(executor, BARBEARIA_A, tabela);
      expect(houveVazamento(medido), tabela).toBe(false);
      const medidoB = await medirVazamento(executor, BARBEARIA_B, tabela);
      expect(houveVazamento(medidoB), tabela).toBe(false);
    }

    // Consultas pelo caso de uso: A não lista nem consulta o que é de B.
    const listaA = await new ListarServicos(servicos).executar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
    });
    expect(listaA.itens.map((s) => s.nome)).toContain('Serviço isolado A');
    expect(listaA.itens.map((s) => s.nome)).not.toContain('Serviço isolado B');
    if (svcB.tipo === 'criado') {
      await expect(servicos.buscarPorId(BARBEARIA_A, svcB.servico.id)).resolves.toBeUndefined();
    }
    if (catB.tipo === 'criada') {
      await expect(categorias.buscarPorId(BARBEARIA_A, catB.categoria.id)).resolves.toBeUndefined();
    }
  });

  it('FK composta recusa serviço cuja categoria é de outra barbearia (mesmo fora da RLS de leitura)', async () => {
    const catB = await criarCategoria(BARBEARIA_B, 'Categoria só de B');
    if (catB.tipo !== 'criada') throw new Error('setup: categoria de B não criada');

    const erro = await capturarErro(
      executor.comBarbearia(BARBEARIA_A, (tx) =>
        tx.insert(servico).values({
          tenantId: BARBEARIA_A,
          categoriaId: catB.categoria.id,
          nome: 'Forjado com categoria de B',
          precoCentavos: 100,
          duracaoMinutos: 10,
          tempoAdicionalMinutos: 0,
          intervaloInicioMinutos: 15,
          ativo: true,
          criadoEm: relogio.agora(),
          atualizadoEm: relogio.agora(),
        }),
      ),
    );
    expect(codigoDoErro(erro)).toBe(FK_VIOLADA);

    // O repositório, com a mesma categoria, responde categoria inválida (não vaza que ela existe).
    const pelaAplicacao = await criarServico(BARBEARIA_A, catB.categoria.id, 'Pelo repositorio');
    expect(pelaAplicacao).toEqual({ tipo: 'categoria_invalida' });
  });

  it('corteo_app não apaga, não troca tenant_id e não altera colunas fora da lista editável', async () => {
    const catA = await criarCategoria(BARBEARIA_A, 'Permissoes A');
    if (catA.tipo !== 'criada') throw new Error('setup: categoria não criada');
    const svc = await criarServico(BARBEARIA_A, catA.categoria.id, 'Permissoes servico');
    if (svc.tipo !== 'criado') throw new Error('setup: serviço não criado');

    const tentativas = [
      `delete from servico where id = '${svc.servico.id}'`,
      `delete from categoria_servico where id = '${catA.categoria.id}'`,
      `update servico set tenant_id = '${BARBEARIA_B}' where id = '${svc.servico.id}'`,
      `update categoria_servico set tenant_id = '${BARBEARIA_B}' where id = '${catA.categoria.id}'`,
      `update servico set criado_em = now() where id = '${svc.servico.id}'`,
      `update categoria_servico set criado_em = now() where id = '${catA.categoria.id}'`,
    ];
    for (const texto of tentativas) {
      const erro = await capturarErro(pool.query(texto));
      expect(codigoDoErro(erro), texto).toBe(PRIVILEGIO_INSUFICIENTE);
    }

    // Continua no lugar, na barbearia A.
    const conferido = await ambiente.poolAdmin.query<{ tenant_id: string }>(
      'select tenant_id from servico where id = $1',
      [svc.servico.id],
    );
    expect(conferido.rows[0]?.tenant_id).toBe(BARBEARIA_A);
  });

  it('nome duplicado entre ativos é recusado com caixa e acento diferentes (sem diferenciar maiúsculas)', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Duplicatas');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    const primeiro = await criarServico(BARBEARIA_A, cat.categoria.id, 'Café com barba');
    expect(primeiro.tipo).toBe('criado');

    expect(await criarServico(BARBEARIA_A, cat.categoria.id, 'CAFÉ COM BARBA')).toEqual({
      tipo: 'nome_duplicado',
    });
    expect(await criarServico(BARBEARIA_A, cat.categoria.id, 'café com barba')).toEqual({
      tipo: 'nome_duplicado',
    });

    // Categoria: mesma regra, também com caixa diferente.
    expect(await criarCategoria(BARBEARIA_A, 'DUPLICATAS')).toEqual({ tipo: 'nome_duplicado' });

    // A mesma regra não vale entre barbearias: B pode usar o nome de A.
    const catB = await criarCategoria(BARBEARIA_B, 'Duplicatas');
    expect(catB.tipo).toBe('criada');
    if (catB.tipo !== 'criada') return;
    expect(await criarServico(BARBEARIA_B, catB.categoria.id, 'Café com barba')).toMatchObject({
      tipo: 'criado',
    });
  });

  it('serviço e categoria inativos (preparados como administrador): 404 para cliente, visíveis ao administrador, e fora da lista de ativos', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Inativa para teste');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    const svc = await criarServico(BARBEARIA_A, cat.categoria.id, 'Servico inativo para teste');
    if (svc.tipo !== 'criado') throw new Error('setup: serviço não criado');
    await desativarComoAdmin('servico', svc.servico.id);
    await desativarComoAdmin('categoria_servico', cat.categoria.id);

    const consultarServico = new ConsultarServico(servicos);
    const consultarCategoria = new ConsultarCategoria(categorias);

    // Cliente: 404 (mesma resposta de inexistente).
    await expect(
      consultarServico.executar(BARBEARIA_A, 'cliente', svc.servico.id),
    ).rejects.toBeInstanceOf(ItemNaoEncontradoError);
    await expect(
      consultarCategoria.executar(BARBEARIA_A, 'cliente', cat.categoria.id),
    ).rejects.toBeInstanceOf(ItemNaoEncontradoError);

    // Administrador: enxerga por id, com o estado inativo.
    const visivel = await consultarServico.executar(BARBEARIA_A, 'administrador', svc.servico.id);
    expect(visivel).toMatchObject({ id: svc.servico.id, ativo: false });
    const categoriaVisivel = await consultarCategoria.executar(
      BARBEARIA_A,
      'administrador',
      cat.categoria.id,
    );
    expect(categoriaVisivel).toMatchObject({ id: cat.categoria.id, ativa: false });

    // A listagem de ativos não traz nenhum dos dois.
    const servicosAtivos = await new ListarServicos(servicos).executar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
    });
    expect(servicosAtivos.itens.map((s) => s.id)).not.toContain(svc.servico.id);
    const categoriasAtivas = await new ListarCategorias(categorias).executar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
    });
    expect(categoriasAtivas.itens.map((c) => c.id)).not.toContain(cat.categoria.id);
  });

  it('serviço não pode ser criado numa categoria inativa', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Categoria desativada');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    await desativarComoAdmin('categoria_servico', cat.categoria.id);
    expect(await criarServico(BARBEARIA_A, cat.categoria.id, 'Servico em categoria morta')).toEqual(
      { tipo: 'categoria_invalida' },
    );
  });

  it('nome de serviço inativo fica livre para reuso entre ativos', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Reuso de nome');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    const antigo = await criarServico(BARBEARIA_A, cat.categoria.id, 'Nome reutilizavel');
    if (antigo.tipo !== 'criado') throw new Error('setup: serviço não criado');
    await desativarComoAdmin('servico', antigo.servico.id);
    expect(await criarServico(BARBEARIA_A, cat.categoria.id, 'NOME REUTILIZAVEL')).toMatchObject({
      tipo: 'criado',
    });
  });

  it('a listagem pagina só os ativos, com total exato, e a consulta devolve preço, duração e data da alteração', async () => {
    // Barbearia C só deste teste, para o total ser exato.
    const cat = await criarCategoria(BARBEARIA_C, 'Paginacao C');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    const ids: string[] = [];
    for (const nome of ['Pag um', 'Pag dois', 'Pag tres']) {
      const r = await criarServico(BARBEARIA_C, cat.categoria.id, nome, { precoCentavos: 2500 });
      if (r.tipo !== 'criado') throw new Error('setup: serviço não criado');
      ids.push(r.servico.id);
    }
    await desativarComoAdmin('servico', ids[2]!);

    const listar = (pagina: number) =>
      new ListarServicos(servicos).executar(BARBEARIA_C, { pagina, tamanho: 1 });
    const pagina1 = await listar(1);
    const pagina2 = await listar(2);
    const pagina3 = await listar(3);
    expect(pagina1.total).toBe(2);
    expect([...pagina1.itens, ...pagina2.itens].map((s) => s.nome)).toEqual(['Pag dois', 'Pag um']);
    expect(pagina3.itens).toEqual([]);
    expect(pagina3.total).toBe(2);

    const consulta = await new ConsultarServico(servicos).executar(BARBEARIA_C, 'cliente', ids[0]!);
    expect(consulta).toMatchObject({
      precoCentavos: 2500,
      duracaoMinutos: 30,
      tempoAdicionalMinutos: 0,
      intervaloInicioMinutos: 15,
      categoria: { id: cat.categoria.id, nome: 'Paginacao C' },
    });
    expect(consulta.atualizadoEm).toBeInstanceOf(Date);
  });

  it('ordem pt-BR: acentos e caixa não mudam a ordem alfabética (ICU), nem na categoria', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Ordenacao');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    for (const nome of ['corte', 'Zebra', 'Ébano', 'Açaí', 'Barba']) {
      const r = await criarServico(BARBEARIA_A, cat.categoria.id, `Ord ${nome}`);
      expect(r.tipo).toBe('criado');
    }
    const lista = await new ListarServicos(servicos).executar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
    });
    const nomes = lista.itens.map((s) => s.nome).filter((n) => n.startsWith('Ord '));
    expect(nomes).toEqual(['Ord Açaí', 'Ord Barba', 'Ord corte', 'Ord Ébano', 'Ord Zebra']);

    const categoriasOrdenadas = await new ListarCategorias(categorias).executar(BARBEARIA_A, {
      pagina: 1,
      tamanho: 100,
    });
    const nomesCategorias = categoriasOrdenadas.itens.map((c) => c.nome);
    expect(nomesCategorias).toEqual(
      [...nomesCategorias].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    );
  });

  it('o id de consulta é normalizado para minúsculas e id malformado não consulta o banco', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Id maiusculo');
    if (cat.tipo !== 'criada') throw new Error('setup: categoria não criada');
    const maiusculo = cat.categoria.id.toUpperCase();
    await expect(
      new ConsultarCategoria(categorias).executar(BARBEARIA_A, 'cliente', maiusculo),
    ).resolves.toMatchObject({ id: cat.categoria.id });
    await expect(
      new ConsultarServico(servicos).executar(BARBEARIA_A, 'cliente', 'nao-e-uuid'),
    ).rejects.toBeInstanceOf(ItemNaoEncontradoError);
    // Id válido e inexistente também é "não encontrado".
    await expect(
      new ConsultarServico(servicos).executar(BARBEARIA_A, 'cliente', randomUUID()),
    ).rejects.toBeInstanceOf(ItemNaoEncontradoError);
  });
});
