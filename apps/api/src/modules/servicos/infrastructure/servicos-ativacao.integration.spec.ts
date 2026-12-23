import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { AlterarCategoria } from '../application/alterar-categoria.js';
import { AlterarServico } from '../application/alterar-servico.js';
import {
  CategoriaComServicosAtivosError,
  CategoriaInativaError,
  DadosCatalogoInvalidosError,
  NomeDuplicadoError,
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

// Dados FICTÍCIOS. Ativação e desativação de categoria e serviço (spec 0006, fatia 3) no PostgreSQL real.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
/** Rodadas de cada corrida: cada uma começa com dados novos. */
const RODADAS = 8;

/** Entrada de alteração com só os campos pedidos (os demais `undefined` = não enviados). */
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

describe('servicos: ativação, desativação e regras categoria–serviço no PostgreSQL real (spec 0006, fatia 3)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let categorias: RepositorioCategoria;
  let servicos: RepositorioServico;
  let alteracaoCategorias: AlteracaoCategoria;
  let alteracaoServicos: AlteracaoServico;
  const relogio = new RelogioFixo();

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    const executor = new ExecutorTransacionalPostgres(pool);
    categorias = new RepositorioCategoriaPostgres(executor);
    servicos = new RepositorioServicoPostgres(executor);
    alteracaoCategorias = new AlteracaoCategoriaPostgres(executor);
    alteracaoServicos = new AlteracaoServicoPostgres(executor);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  const desativarOuAtivarCategoria = (barbearia: string, id: string, ativa: boolean) =>
    new AlterarCategoria(alteracaoCategorias, relogio).executar(barbearia, id, { ativa });
  const alterarServico = (barbearia: string, id: string, entrada: EntradaAlteracaoServico) =>
    new AlterarServico(alteracaoServicos, relogio).executar(barbearia, id, entrada);

  async function criarCategoria(barbearia: string, nome: string): Promise<string> {
    const r = await categorias.criar(barbearia, { nome }, relogio.agora());
    if (r.tipo !== 'criada') throw new Error(`setup: categoria "${nome}" não criada (${r.tipo})`);
    return r.categoria.id;
  }

  async function criarServico(
    barbearia: string,
    categoriaId: string,
    nome: string,
  ): Promise<string> {
    const r = await servicos.criar(
      barbearia,
      {
        categoriaId,
        nome,
        descricao: null,
        precoCentavos: 3000,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
        intervaloInicioMinutos: 15,
      },
      relogio.agora(),
    );
    if (r.tipo !== 'criado') throw new Error(`setup: serviço "${nome}" não criado (${r.tipo})`);
    return r.servico.id;
  }

  /** Serviço inativo por alteração real (a própria fatia), para preparar cenários. */
  async function desativarServico(barbearia: string, id: string): Promise<void> {
    await alterarServico(barbearia, id, alteracao({ ativo: false }));
  }

  /** Invariante da spec: nenhum serviço ativo numa categoria inativa (visão administrativa, sem RLS). */
  async function contarAtivosEmCategoriaInativa(): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      `select count(*)::int as n from servico s
         join categoria_servico c on c.tenant_id = s.tenant_id and c.id = s.categoria_id
        where s.ativo and not c.ativa`,
    );
    return r.rows[0]?.n ?? 0;
  }

  it('o catálogo continua limpo depois da fatia 3', async () => {
    await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
  });

  it('desativar categoria com serviço ativo é recusado (409 em ativa); depois de desativar o serviço, aceito', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat com ativo');
    const svc = await criarServico(BARBEARIA_A, cat, 'Servico ainda ativo');

    await expect(desativarOuAtivarCategoria(BARBEARIA_A, cat, false)).rejects.toBeInstanceOf(
      CategoriaComServicosAtivosError,
    );
    const ainda = await categorias.buscarPorId(BARBEARIA_A, cat);
    expect(ainda?.ativa).toBe(true);

    await desativarServico(BARBEARIA_A, svc);
    await expect(desativarOuAtivarCategoria(BARBEARIA_A, cat, false)).resolves.toMatchObject({
      ativa: false,
    });
  });

  it('reativar serviço cuja categoria está inativa é recusado (409 em categoriaId) e o serviço segue inativo', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat reativacao');
    const svc = await criarServico(BARBEARIA_A, cat, 'Servico reativacao');
    await desativarServico(BARBEARIA_A, svc);
    await desativarOuAtivarCategoria(BARBEARIA_A, cat, false);

    await expect(
      alterarServico(BARBEARIA_A, svc, alteracao({ ativo: true })),
    ).rejects.toBeInstanceOf(CategoriaInativaError);
    const depois = await servicos.buscarPorId(BARBEARIA_A, svc);
    expect(depois?.ativo).toBe(false);
  });

  it('reativar serviço com nome já usado por um ativo é 409 no campo nome', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat nome reativar');
    const antigo = await criarServico(BARBEARIA_A, cat, 'Nome para reativar');
    await desativarServico(BARBEARIA_A, antigo);
    await criarServico(BARBEARIA_A, cat, 'NOME PARA REATIVAR');

    await expect(
      alterarServico(BARBEARIA_A, antigo, alteracao({ ativo: true })),
    ).rejects.toBeInstanceOf(NomeDuplicadoError);
    expect((await servicos.buscarPorId(BARBEARIA_A, antigo))?.ativo).toBe(false);
  });

  it('reativar serviço com categoria ativa e nome livre é aceito', async () => {
    const cat = await criarCategoria(BARBEARIA_B, 'Cat reativar livre');
    const svc = await criarServico(BARBEARIA_B, cat, 'Servico reativar livre');
    await desativarServico(BARBEARIA_B, svc);
    await expect(
      alterarServico(BARBEARIA_B, svc, alteracao({ ativo: true })),
    ).resolves.toMatchObject({ ativo: true });
  });

  it('ativo e ativa com tipo errado são recusados com erro no campo', async () => {
    const cat = await criarCategoria(BARBEARIA_A, 'Cat tipo errado');
    const svc = await criarServico(BARBEARIA_A, cat, 'Servico tipo errado');
    await expect(
      alterarServico(BARBEARIA_A, svc, alteracao({ ativo: 'sim' })),
    ).rejects.toBeInstanceOf(DadosCatalogoInvalidosError);
    await expect(
      new AlterarCategoria(alteracaoCategorias, relogio).executar(BARBEARIA_A, cat, {
        ativa: 'nao',
      }),
    ).rejects.toBeInstanceOf(DadosCatalogoInvalidosError);
  });

  describe('corridas repetidas: nunca sobra serviço ativo em categoria inativa', () => {
    it(`desativar categoria × criar serviço (${RODADAS} rodadas)`, async () => {
      for (let i = 0; i < RODADAS; i++) {
        const cat = await criarCategoria(BARBEARIA_A, `Corrida criar ${i}`);
        const [desativou, criou] = await Promise.allSettled([
          desativarOuAtivarCategoria(BARBEARIA_A, cat, false),
          servicos.criar(
            BARBEARIA_A,
            {
              categoriaId: cat,
              nome: `Corrida criar svc ${i}`,
              descricao: null,
              precoCentavos: 1000,
              duracaoMinutos: 10,
              tempoAdicionalMinutos: 0,
              intervaloInicioMinutos: 15,
            },
            relogio.agora(),
          ),
        ]);
        // Ou a criação entra antes e a desativação é recusada, ou a desativação entra antes e a criação
        // não acha categoria ativa. Qualquer outro resultado é falha.
        const criouServico = criou.status === 'fulfilled' && criou.value.tipo === 'criado';
        if (criouServico) {
          expect(desativou.status, `rodada ${i}`).toBe('rejected');
          expect((desativou as PromiseRejectedResult).reason).toBeInstanceOf(
            CategoriaComServicosAtivosError,
          );
        } else {
          expect(desativou.status, `rodada ${i}`).toBe('fulfilled');
          expect(criou, `rodada ${i}`).toMatchObject({
            status: 'fulfilled',
            value: { tipo: 'categoria_invalida' },
          });
        }
        expect(await contarAtivosEmCategoriaInativa(), `rodada ${i}`).toBe(0);
      }
    });

    it(`desativar categoria × mover serviço ativo para ela (${RODADAS} rodadas)`, async () => {
      for (let i = 0; i < RODADAS; i++) {
        const origem = await criarCategoria(BARBEARIA_A, `Origem mover ${i}`);
        const destino = await criarCategoria(BARBEARIA_A, `Destino mover ${i}`);
        const svc = await criarServico(BARBEARIA_A, origem, `Servico mover ${i}`);
        const [desativou, moveu] = await Promise.allSettled([
          desativarOuAtivarCategoria(BARBEARIA_A, destino, false),
          alterarServico(BARBEARIA_A, svc, alteracao({ categoriaId: destino })),
        ]);
        if (moveu.status === 'fulfilled') {
          expect(desativou.status, `rodada ${i}`).toBe('rejected');
        } else {
          expect(moveu.reason, `rodada ${i}`).toBeInstanceOf(DadosCatalogoInvalidosError);
          expect(desativou.status, `rodada ${i}`).toBe('fulfilled');
        }
        expect(await contarAtivosEmCategoriaInativa(), `rodada ${i}`).toBe(0);
      }
    });

    it(`desativar categoria × reativar serviço inativo dela (${RODADAS} rodadas)`, async () => {
      for (let i = 0; i < RODADAS; i++) {
        const cat = await criarCategoria(BARBEARIA_A, `Corrida reativar ${i}`);
        const svc = await criarServico(BARBEARIA_A, cat, `Servico corrida reativar ${i}`);
        await desativarServico(BARBEARIA_A, svc);
        const [desativou, reativou] = await Promise.allSettled([
          desativarOuAtivarCategoria(BARBEARIA_A, cat, false),
          alterarServico(BARBEARIA_A, svc, alteracao({ ativo: true })),
        ]);
        if (reativou.status === 'fulfilled') {
          expect(desativou.status, `rodada ${i}`).toBe('rejected');
        } else {
          expect(reativou.reason, `rodada ${i}`).toBeInstanceOf(CategoriaInativaError);
          expect(desativou.status, `rodada ${i}`).toBe('fulfilled');
        }
        expect(await contarAtivosEmCategoriaInativa(), `rodada ${i}`).toBe(0);
      }
    });
  });
});
