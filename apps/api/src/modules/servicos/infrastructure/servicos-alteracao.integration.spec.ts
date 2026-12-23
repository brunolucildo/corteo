import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { AlterarCategoria } from '../application/alterar-categoria.js';
import { AlterarServico } from '../application/alterar-servico.js';
import {
  DadosCatalogoInvalidosError,
  ItemNaoEncontradoError,
  NomeDuplicadoError,
} from '../application/erros.js';
import {
  AlteracaoCategoria,
  AlteracaoServico,
  RepositorioCategoria,
  RepositorioServico,
  type ResultadoCriacaoCategoria,
  type ResultadoCriacaoServico,
} from '../domain/repositorios.js';
import type { EntradaServico } from '../domain/servico.js';
import { AlteracaoCategoriaPostgres } from './repositorio-categoria-postgres.js';
import {
  AlteracaoServicoPostgres,
  RepositorioServicoPostgres,
} from './repositorio-servico-postgres.js';
import { RepositorioCategoriaPostgres } from './repositorio-categoria-postgres.js';

// Dados FICTÍCIOS. Barbearias A e B (B só para o "mesmo nome em A e B"), PostgreSQL real, papel corteo_app.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const CODIGO_CATEGORIA_INEXISTENTE = '99999999-9999-4999-8999-999999999999';

/** Entrada completa com só os campos pedidos preenchidos (os demais `undefined` = não enviados). */
function alteracao(parcial: Partial<EntradaServico>): EntradaServico {
  return {
    categoriaId: undefined,
    nome: undefined,
    descricao: undefined,
    precoCentavos: undefined,
    duracaoMinutos: undefined,
    tempoAdicionalMinutos: undefined,
    ...parcial,
  };
}

describe('servicos: alteração, unicidade e corridas no PostgreSQL real (spec 0006, fatia 2)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let categorias: RepositorioCategoria;
  let servicos: RepositorioServico;
  let alterarCategoriaRepo: AlteracaoCategoria;
  let alterarServicoRepo: AlteracaoServico;
  const relogio = new RelogioFixo();

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    executor = new ExecutorTransacionalPostgres(pool);
    categorias = new RepositorioCategoriaPostgres(executor);
    servicos = new RepositorioServicoPostgres(executor);
    alterarCategoriaRepo = new AlteracaoCategoriaPostgres(executor);
    alterarServicoRepo = new AlteracaoServicoPostgres(executor);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  const alterarCategoria = (): AlterarCategoria =>
    new AlterarCategoria(alterarCategoriaRepo, relogio);
  const alterarServico = (): AlterarServico => new AlterarServico(alterarServicoRepo, relogio);

  async function criarCategoria(barbearia: string, nome: string): Promise<string> {
    const r: ResultadoCriacaoCategoria = await categorias.criar(
      barbearia,
      { nome },
      relogio.agora(),
    );
    if (r.tipo !== 'criada') throw new Error(`setup: categoria "${nome}" não criada (${r.tipo})`);
    return r.categoria.id;
  }

  async function criarServico(
    barbearia: string,
    categoriaId: string,
    nome: string,
    extra: Partial<Omit<EntradaServico, 'categoriaId' | 'nome'>> = {},
  ): Promise<string> {
    const r: ResultadoCriacaoServico = await servicos.criar(
      barbearia,
      {
        categoriaId,
        nome,
        descricao: null,
        precoCentavos: 3000,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
        intervaloInicioMinutos: 15,
        ...extra,
      } as Parameters<RepositorioServico['criar']>[1],
      relogio.agora(),
    );
    if (r.tipo !== 'criado') throw new Error(`setup: serviço "${nome}" não criado (${r.tipo})`);
    return r.servico.id;
  }

  /** Desativação feita pelo papel administrativo (a fatia 3 é que trará o caso de uso). */
  async function desativarComoAdmin(tabela: 'servico' | 'categoria_servico', id: string) {
    const coluna = tabela === 'servico' ? 'ativo' : 'ativa';
    await ambiente.poolAdmin.query(`update ${tabela} set ${coluna} = false where id = $1`, [id]);
  }

  it('a aplicação altera o intervalo de início (grant por coluna); repetir o valor não mexe na data', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat intervalo');
    const id = await criarServico(BARBEARIA_A, cat, 'Com intervalo');
    const antes = await alterarServico().executar(
      BARBEARIA_A,
      id,
      alteracao({ intervaloInicioMinutos: 60 }),
    );
    expect(antes.intervaloInicioMinutos).toBe(60);
    relogio.definir(new Date(antes.atualizadoEm.getTime() + 60_000));
    const depois = await alterarServico().executar(
      BARBEARIA_A,
      id,
      alteracao({ intervaloInicioMinutos: 60 }),
    );
    expect(depois.atualizadoEm).toEqual(antes.atualizadoEm);
  });

  it('linha gravada sem o campo (anterior à migration) vale 15; o banco recusa 0', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat padrao');
    const r = await ambiente.poolAdmin.query<{ id: string; intervalo_inicio_minutos: number }>(
      `insert into servico (tenant_id, categoria_id, nome, preco_centavos, duracao_minutos,
         tempo_adicional_minutos, ativo, criado_em, atualizado_em)
       values ($1, $2, 'Antigo', 1, 30, 0, true, now(), now())
       returning id, intervalo_inicio_minutos`,
      [BARBEARIA_A, cat],
    );
    expect(r.rows[0]?.intervalo_inicio_minutos).toBe(15);
    await expect(
      ambiente.poolAdmin.query('update servico set intervalo_inicio_minutos = 0 where id = $1', [
        r.rows[0]?.id,
      ]),
    ).rejects.toMatchObject({ constraint: 'servico_intervalo_inicio_positivo' });
  });

  it('o catálogo continua limpo depois da fatia 2 (RLS e política padrão)', async () => {
    await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
  });

  it('nome duplicado por caixa e NFC (acento decomposto) é 409 ao renomear', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat nfc');
    await criarServico(BARBEARIA_A, cat, 'Corte Cl\u00e1ssico');
    const outro = await criarServico(BARBEARIA_A, cat, 'Outro nome nfc');

    // Forma decomposta (a + combinante) e caixa diferente: o domínio normaliza para NFC antes de gravar.
    await expect(
      alterarServico().executar(BARBEARIA_A, outro, alteracao({ nome: 'corte Cla\u0301ssico' })),
    ).rejects.toBeInstanceOf(NomeDuplicadoError);

    // O nome do próprio serviço (mesma caixa) não conflita consigo mesmo.
    await expect(
      alterarServico().executar(BARBEARIA_A, outro, alteracao({ nome: 'Outro nome NFC' })),
    ).resolves.toMatchObject({ nome: 'Outro nome NFC' });
  });

  it('nome de serviço inativo fica livre: outro serviço pode assumi-lo por alteração', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat livre');
    const antigo = await criarServico(BARBEARIA_A, cat, 'Nome liberado');
    const novo = await criarServico(BARBEARIA_A, cat, 'Outro para liberar');
    await desativarComoAdmin('servico', antigo);

    await expect(
      alterarServico().executar(BARBEARIA_A, novo, alteracao({ nome: 'NOME LIBERADO' })),
    ).resolves.toMatchObject({ nome: 'NOME LIBERADO', ativo: true });
  });

  it('o mesmo nome pode existir em A e em B; renomear em B para o nome de A é permitido', async () => {
    const catA = await criarCategoria(BARBEARIA_A, 'Cat A multi');
    await criarServico(BARBEARIA_A, catA, 'Nome compartilhado');
    const catB = await criarCategoria(BARBEARIA_B, 'Cat B multi');
    const emB = await criarServico(BARBEARIA_B, catB, 'Outro em B');

    await expect(
      alterarServico().executar(BARBEARIA_B, emB, alteracao({ nome: 'Nome compartilhado' })),
    ).resolves.toMatchObject({ nome: 'Nome compartilhado' });
  });

  it('duas criações simultâneas do mesmo nome: uma criada e uma nome_duplicado', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat corrida criar');
    const resultados = await Promise.all([
      servicos.criar(
        BARBEARIA_A,
        {
          categoriaId: cat,
          nome: 'Corrida criar',
          descricao: null,
          precoCentavos: 1000,
          duracaoMinutos: 10,
          tempoAdicionalMinutos: 0,
          intervaloInicioMinutos: 15,
        },
        relogio.agora(),
      ),
      servicos.criar(
        BARBEARIA_A,
        {
          categoriaId: cat,
          nome: 'CORRIDA CRIAR',
          descricao: null,
          precoCentavos: 1000,
          duracaoMinutos: 10,
          tempoAdicionalMinutos: 0,
          intervaloInicioMinutos: 15,
        },
        relogio.agora(),
      ),
    ]);
    expect(resultados.map((r) => r.tipo).sort()).toEqual(['criado', 'nome_duplicado']);
  });

  it('duas renomeações simultâneas para o mesmo nome: um sucesso e um 409', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat corrida renomear');
    const x = await criarServico(BARBEARIA_A, cat, 'Renomear X');
    const y = await criarServico(BARBEARIA_A, cat, 'Renomear Y');

    const resultados = await Promise.allSettled([
      alterarServico().executar(BARBEARIA_A, x, alteracao({ nome: 'Mesmo novo' })),
      alterarServico().executar(BARBEARIA_A, y, alteracao({ nome: 'MESMO NOVO' })),
    ]);
    const sucessos = resultados.filter((r) => r.status === 'fulfilled');
    const falhas = resultados.filter((r) => r.status === 'rejected');
    expect(sucessos).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect((falhas[0] as PromiseRejectedResult).reason).toBeInstanceOf(NomeDuplicadoError);
  });

  it('atualizadoEm muda quando o preço muda e não muda quando nada muda', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat data');
    const id = await criarServico(BARBEARIA_A, cat, 'Servico data');
    const antes = await alterarServico().executar(
      BARBEARIA_A,
      id,
      alteracao({ nome: 'Servico data' }),
    );

    relogio.avancarMs(60_000);
    const comPreco = await alterarServico().executar(
      BARBEARIA_A,
      id,
      alteracao({ precoCentavos: 5200 }),
    );
    expect(comPreco.precoCentavos).toBe(5200);
    expect(comPreco.atualizadoEm.getTime()).toBe(relogio.agora().getTime());
    expect(comPreco.atualizadoEm.getTime()).toBeGreaterThan(antes.atualizadoEm.getTime());

    relogio.avancarMs(60_000);
    const semMudanca = await alterarServico().executar(
      BARBEARIA_A,
      id,
      alteracao({ precoCentavos: 5200, nome: 'Servico data' }),
    );
    expect(semMudanca.atualizadoEm.getTime()).toBe(comPreco.atualizadoEm.getTime());
  });

  it('serviço pode manter a categoria inativa, mas trocar para uma categoria inativa é recusado', async () => {
    const ativa = await criarCategoria(BARBEARIA_A, 'Cat trocar ativa');
    const outraInativa = await criarCategoria(BARBEARIA_A, 'Cat trocar inativa');
    const outraAtiva = await criarCategoria(BARBEARIA_A, 'Cat trocar outra');
    const id = await criarServico(BARBEARIA_A, ativa, 'Servico troca categoria');
    await desativarComoAdmin('categoria_servico', outraInativa);

    // Trocar para categoria inativa: recusado com erro no campo categoriaId.
    const recusado = await alterarServico()
      .executar(BARBEARIA_A, id, alteracao({ categoriaId: outraInativa }))
      .catch((erro: unknown) => erro);
    expect(recusado).toBeInstanceOf(DadosCatalogoInvalidosError);
    expect((recusado as DadosCatalogoInvalidosError).erros).toEqual([
      { campo: 'categoriaId', mensagem: 'Escolha uma categoria ativa.' },
    ]);

    // Serviço que já está numa categoria inativa mantém a categoria ao ser editado.
    await desativarComoAdmin('categoria_servico', ativa);
    await expect(
      alterarServico().executar(
        BARBEARIA_A,
        id,
        alteracao({ categoriaId: ativa, precoCentavos: 4100 }),
      ),
    ).resolves.toMatchObject({ precoCentavos: 4100, categoria: { id: ativa } });

    // Trocar para outra categoria ativa é aceito.
    await expect(
      alterarServico().executar(BARBEARIA_A, id, alteracao({ categoriaId: outraAtiva })),
    ).resolves.toMatchObject({ categoria: { id: outraAtiva } });
  });

  it('categoria de B e categoria inexistente são recusadas ao trocar, com a mesma mensagem', async () => {
    const catA = await criarCategoria(BARBEARIA_A, 'Cat troca isolada');
    const catB = await criarCategoria(BARBEARIA_B, 'Cat troca de B');
    const id = await criarServico(BARBEARIA_A, catA, 'Servico troca isolada');

    for (const categoriaId of [catB, CODIGO_CATEGORIA_INEXISTENTE]) {
      await expect(
        alterarServico().executar(BARBEARIA_A, id, alteracao({ categoriaId })),
      ).rejects.toBeInstanceOf(DadosCatalogoInvalidosError);
    }
  });

  it('serviço de outra barbearia não é alterado: 404 para o id de B com o cabeçalho de A', async () => {
    const catB = await criarCategoria(BARBEARIA_B, 'Cat 404 B');
    const idDeB = await criarServico(BARBEARIA_B, catB, 'Servico so de B');
    await expect(
      alterarServico().executar(BARBEARIA_A, idDeB, alteracao({ precoCentavos: 1 })),
    ).rejects.toBeInstanceOf(ItemNaoEncontradoError);
  });

  it('renomear categoria: duplicado por caixa é 409; trocar só a caixa do próprio nome é aceito', async () => {
    await criarCategoria(BARBEARIA_A, 'Cabelo renomear');
    const outra = await criarCategoria(BARBEARIA_A, 'Barba renomear');

    await expect(
      alterarCategoria().executar(BARBEARIA_A, outra, { nome: 'CABELO RENOMEAR' }),
    ).rejects.toBeInstanceOf(NomeDuplicadoError);

    const mesma = await criarCategoria(BARBEARIA_A, 'Bigode renomear');
    await expect(
      alterarCategoria().executar(BARBEARIA_A, mesma, { nome: 'BIGODE RENOMEAR' }),
    ).resolves.toMatchObject({ nome: 'BIGODE RENOMEAR' });
  });

  it('renomear categoria para o próprio nome não muda atualizadoEm', async () => {
    const id = await criarCategoria(BARBEARIA_A, 'Categoria sem mudanca');
    const antes = await alterarCategoria().executar(BARBEARIA_A, id, {
      nome: 'Categoria sem mudanca',
    });
    relogio.avancarMs(60_000);
    const depois = await alterarCategoria().executar(BARBEARIA_A, id, {
      nome: 'Categoria sem mudanca',
    });
    expect(depois.atualizadoEm.getTime()).toBe(antes.atualizadoEm.getTime());
  });
});
