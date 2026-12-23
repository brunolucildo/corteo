import { randomInt } from 'node:crypto';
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
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { CriarProfissional } from '../application/criar-profissional.js';
import { FiltroRestritoError } from '../application/erros.js';
import { ListarProfissionais } from '../application/listar-profissionais.js';
import { VisaoDeProfissionais } from '../application/visao.js';
import type { EntradaProfissional } from '../domain/profissional.js';
import { RepositorioProfissionalPostgres } from './repositorio-profissional-postgres.js';

// Dados FICTÍCIOS. Fatia 6 da spec 0007 em PostgreSQL real: busca, estado, ordenação, paginação e o recorte
// por serviço (inclusive serviço inativo, que não aparece para quem não é administrador).
const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function codigoAleatorio(): string {
  let codigo = '';
  for (let i = 0; i < 8; i++) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return codigo;
}

/** `EntradaProfissional` exige as três chaves; o que não é enviado vai `undefined`. */
function entradaDe(
  parcial: Partial<Record<'nomeExibicao' | 'ativo' | 'servicoIds', unknown>>,
): EntradaProfissional {
  return { nomeExibicao: undefined, ativo: undefined, servicoIds: undefined, ...parcial };
}

describe('profissionais: listagem com busca, estado, ordenação e serviço (PostgreSQL real, spec 0007 fatia 6)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let listar: ListarProfissionais;
  let criar: CriarProfissional;
  let servicos: ServicosDaBarbearia;
  let barbearia: string;
  let outraBarbearia: string;
  let servicoAtivo: string;
  let servicoInativo: string;
  let servicoDaOutra: string;
  const relogio = new RelogioFixo(new Date('2026-12-23T12:00:00.000Z'));

  async function novaBarbearia(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Listagem Ficticia', $1, 'UTC', true) returning id`,
      [codigoAleatorio()],
    );
    return r.rows[0]!.id;
  }

  async function servicoDe(barbeariaId: string, nome: string): Promise<string> {
    const categoria = await criarCategoriaFicticia(ambiente.poolAdmin, barbeariaId, `Cat ${nome}`);
    return criarServicoFicticio(ambiente.poolAdmin, barbeariaId, categoria, nome);
  }

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    executor = new ExecutorTransacionalPostgres(pool);
    servicos = await servicosDaBarbeariaComExecutor(executor);
    const repositorio = new RepositorioProfissionalPostgres();
    const visao = new VisaoDeProfissionais(repositorio, servicos);
    listar = new ListarProfissionais(executor, repositorio, visao);
    criar = new CriarProfissional(executor, repositorio, servicos, visao, relogio);

    barbearia = await novaBarbearia();
    outraBarbearia = await novaBarbearia();
    servicoAtivo = await servicoDe(barbearia, 'Corte');
    servicoInativo = await servicoDe(barbearia, 'Barba Antiga');
    servicoDaOutra = await servicoDe(outraBarbearia, 'Corte da Outra');
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('20 profissionais pelo serviço: a paginação cobre todos, sem repetir, com total e ordem por nome', async () => {
    const ids: string[] = [];
    for (let i = 1; i <= 20; i++) {
      const nome = `Profissional ${String(i).padStart(2, '0')}`;
      ids.push(
        (
          await criar.executar(
            barbearia,
            entradaDe({ nomeExibicao: nome, servicoIds: [servicoAtivo] }),
          )
        ).id,
      );
    }

    const paginas = [];
    for (let pagina = 1; pagina <= 3; pagina++) {
      paginas.push(
        await listar.executar(
          barbearia,
          { pagina, tamanho: 7, servicoId: servicoAtivo },
          'cliente',
        ),
      );
    }
    expect(paginas.map((p) => p.itens.length)).toEqual([7, 7, 6]);
    expect(paginas.every((p) => p.total >= 20)).toBe(true);
    const todos = paginas.flatMap((p) => p.itens.map((i) => i.id));
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos).toEqual(expect.arrayContaining(ids));
    const nomes = paginas.flatMap((p) => p.itens.map((i) => i.nomeExibicao));
    expect(nomes).toEqual([...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  });

  it('busca trata % e _ como texto literal, sem ignorar maiúsculas', async () => {
    await criar.executar(
      barbearia,
      entradaDe({ nomeExibicao: 'Ana 100% Corte', servicoIds: [servicoAtivo] }),
    );
    await criar.executar(
      barbearia,
      entradaDe({ nomeExibicao: 'Ana 100x Corte', servicoIds: [servicoAtivo] }),
    );
    await criar.executar(barbearia, entradaDe({ nomeExibicao: 'a_b Sigla' }));
    await criar.executar(barbearia, entradaDe({ nomeExibicao: 'axb Sigla' }));

    const porPorcento = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 50, busca: '100%' },
      'cliente',
    );
    expect(porPorcento.itens.map((i) => i.nomeExibicao)).toEqual(['Ana 100% Corte']);

    const porSublinhado = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 50, busca: 'a_b' },
      'cliente',
    );
    expect(porSublinhado.itens.map((i) => i.nomeExibicao)).toEqual(['a_b Sigla']);

    const semCaixa = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 50, busca: 'ANA 100' },
      'cliente',
    );
    expect(semCaixa.itens.map((i) => i.nomeExibicao).sort()).toEqual([
      'Ana 100% Corte',
      'Ana 100x Corte',
    ]);
  });

  it('ordem de dicionário pt-BR: acentos junto da letra base (Eduardo antes de Émerson, Émerson antes de Ésio)', async () => {
    for (const nome of [
      'Ésio Acento',
      'Émerson Acento',
      'Eduardo Acento',
      'Bruno Acento',
      'Ana Acento',
    ]) {
      await criar.executar(barbearia, entradaDe({ nomeExibicao: nome }));
    }
    const { itens } = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, busca: 'Acento' },
      'cliente',
    );
    expect(itens.map((i) => i.nomeExibicao)).toEqual([
      'Ana Acento',
      'Bruno Acento',
      'Eduardo Acento',
      'Émerson Acento',
      'Ésio Acento',
    ]);
  });

  it('estado: quem não é administrador recebe 403 ao pedir inativos ou todos; o administrador vê', async () => {
    const inativo = await criar.executar(
      barbearia,
      entradaDe({ nomeExibicao: 'Inativo Listagem', ativo: false }),
    );
    for (const estado of ['inativos', 'todos'] as const) {
      await expect(
        listar.executar(barbearia, { pagina: 1, tamanho: 20, estado }, 'barbeiro'),
      ).rejects.toBeInstanceOf(FiltroRestritoError);
    }
    const admin = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, estado: 'inativos', busca: 'Inativo Listagem' },
      'administrador',
    );
    expect(admin.itens.map((i) => i.id)).toEqual([inativo.id]);
    const ativosDoCliente = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, busca: 'Inativo Listagem' },
      'cliente',
    );
    expect(ativosDoCliente.itens).toEqual([]);
  });

  it('serviço inativo: vazio para quem não é administrador; o administrador vê quem já o executava', async () => {
    const executa = await criar.executar(
      barbearia,
      entradaDe({ nomeExibicao: 'Executa Inativo', servicoIds: [servicoInativo] }),
    );
    await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [
      servicoInativo,
    ]);

    const cliente = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, servicoId: servicoInativo },
      'cliente',
    );
    expect(cliente).toEqual({ itens: [], total: 0, pagina: 1, tamanho: 100 });
    const barbeiro = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, servicoId: servicoInativo },
      'barbeiro',
    );
    expect(barbeiro.itens).toEqual([]);

    const admin = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, servicoId: servicoInativo },
      'administrador',
    );
    expect(admin.itens.map((i) => i.id)).toEqual([executa.id]);
  });

  it('servicoId de outra barbearia não traz profissional daqui nem de lá', async () => {
    await criar.executar(
      outraBarbearia,
      entradaDe({ nomeExibicao: 'Da Outra', servicoIds: [servicoDaOutra] }),
    );
    const daqui = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, servicoId: servicoDaOutra },
      'administrador',
    );
    expect(daqui.itens).toEqual([]);
    const dela = await listar.executar(
      outraBarbearia,
      { pagina: 1, tamanho: 100, servicoId: servicoDaOutra },
      'administrador',
    );
    expect(dela.itens.map((i) => i.nomeExibicao)).toEqual(['Da Outra']);
  });

  it('ordenação por atualizadoEm desc traz o mais recente primeiro', async () => {
    const antigo = await criar.executar(
      barbearia,
      entradaDe({ nomeExibicao: 'Ordem Antigo Tempo' }),
    );
    const novo = await criar.executar(barbearia, entradaDe({ nomeExibicao: 'Ordem Novo Tempo' }));
    await ambiente.poolAdmin.query(
      "update profissional set atualizado_em = '2020-01-01T00:00:00Z' where id = $1",
      [antigo.id],
    );
    await ambiente.poolAdmin.query(
      "update profissional set atualizado_em = '2030-01-01T00:00:00Z' where id = $1",
      [novo.id],
    );
    const { itens } = await listar.executar(
      barbearia,
      {
        pagina: 1,
        tamanho: 100,
        busca: 'Ordem',
        ordenacao: { campo: 'atualizadoEm', direcao: 'desc' },
      },
      'cliente',
    );
    expect(itens.map((i) => i.id)).toEqual([novo.id, antigo.id]);
  });

  it('o recorte é da barbearia: a listagem de A não traz profissional de B', async () => {
    await criar.executar(outraBarbearia, entradaDe({ nomeExibicao: 'Somente Na Outra Barbearia' }));
    const { itens } = await listar.executar(
      barbearia,
      { pagina: 1, tamanho: 100, busca: 'Somente Na Outra' },
      'administrador',
    );
    expect(itens).toEqual([]);
  });
});
