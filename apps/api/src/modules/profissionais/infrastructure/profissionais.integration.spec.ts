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
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { houveVazamento, medirVazamento } from '../../../../test/verificar-isolamento.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { ConsultarProfissional } from '../application/consultar-profissional.js';
import { CriarProfissional } from '../application/criar-profissional.js';
import { ListarProfissionais } from '../application/listar-profissionais.js';
import { VisaoDeProfissionais } from '../application/visao.js';
import {
  DadosProfissionalInvalidosError,
  ProfissionalNaoEncontradoError,
} from '../application/erros.js';
import { MENSAGEM_SERVICOS_INVALIDOS, type EntradaProfissional } from '../domain/profissional.js';
import { RepositorioProfissionalPostgres } from './repositorio-profissional-postgres.js';

// Dados FICTÍCIOS. Fatia 1 da spec 0007 em PostgreSQL real, pelo papel da aplicação (corteo_app):
// catálogo, vazamento entre barbearias, FKs compostas, unique parcial, CHECK e grants.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const PRIVILEGIO_INSUFICIENTE = '42501';
const FK_VIOLADA = '23503';
const UNICA_VIOLADA = '23505';
const CHECK_VIOLADA = '23514';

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

/** `EntradaProfissional` exige as três chaves (o controller sempre as passa); o que não é enviado vai `undefined`. */
function entradaDe(
  parcial: Partial<Record<'nomeExibicao' | 'ativo' | 'servicoIds', unknown>>,
): EntradaProfissional {
  return { nomeExibicao: undefined, ativo: undefined, servicoIds: undefined, ...parcial };
}

describe('profissionais: persistência, RLS, FKs, grants e catálogo (PostgreSQL real, spec 0007 fatia 1)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let profissionais: RepositorioProfissionalPostgres;
  let criar: CriarProfissional;
  let listar: ListarProfissionais;
  let consultar: ConsultarProfissional;
  const relogio = new RelogioFixo();
  let servicoA: string;
  let servicoInativoA: string;
  let servicoB: string;
  let contaComVinculo: string;
  let contaSemVinculo: string;

  /** Executa SQL como papel da aplicação, dentro da barbearia informada, e desfaz (para provar a negativa). */
  async function comoAplicacao(barbearia: string, sql: string, valores: unknown[] = []) {
    const cliente = await pool.connect();
    try {
      await cliente.query('begin');
      await cliente.query("select set_config('app.tenant_id', $1, true)", [barbearia]);
      await cliente.query(sql, valores);
      await cliente.query('commit');
    } catch (erro) {
      await cliente.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async function criarConta(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Pessoa Ficticia', `prof.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function vincular(barbearia: string, conta: string, papel: string): Promise<void> {
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, $3, true, now(), now())`,
      [barbearia, conta, papel],
    );
  }

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'UTC'), ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    executor = new ExecutorTransacionalPostgres(pool);
    const cat = await criarCategoriaFicticia(ambiente.poolAdmin, BARBEARIA_A, 'Cabelo');
    const catB = await criarCategoriaFicticia(ambiente.poolAdmin, BARBEARIA_B, 'Cabelo B');
    servicoA = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_A, cat, 'Corte');
    servicoInativoA = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_A, cat, 'Antigo');
    servicoB = await criarServicoFicticio(ambiente.poolAdmin, BARBEARIA_B, catB, 'Corte B');
    await ambiente.poolAdmin.query('update servico set ativo = false where id = $1', [
      servicoInativoA,
    ]);

    contaComVinculo = await criarConta();
    contaSemVinculo = await criarConta();
    await vincular(BARBEARIA_A, contaComVinculo, 'barbeiro');

    profissionais = new RepositorioProfissionalPostgres();
    const servicosDaBarbearia = await servicosDaBarbeariaComExecutor(executor);
    const visao = new VisaoDeProfissionais(profissionais, servicosDaBarbearia);
    criar = new CriarProfissional(executor, profissionais, servicosDaBarbearia, visao, relogio);
    listar = new ListarProfissionais(executor, profissionais, visao);
    consultar = new ConsultarProfissional(executor, profissionais, visao);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('catálogo migrado: profissional e profissional_servico com RLS forçada e a política padrão', async () => {
    await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
  });

  it('criação real: nasce ativa, com serviços ativos; serviço inativo novo é recusado com a mesma mensagem', async () => {
    const criado = await criar.executar(
      BARBEARIA_A,
      entradaDe({
        nomeExibicao: 'Ana Criada',
        servicoIds: [servicoA],
      }),
    );
    expect(criado.ativo).toBe(true);
    expect(criado.servicos.map((s) => s.id)).toEqual([servicoA]);

    for (const servicoIds of [[servicoInativoA], [randomUUID()], [servicoB]]) {
      const erro = await capturarErro(
        criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Recusada', servicoIds })),
      );
      expect(erro).toBeInstanceOf(DadosProfissionalInvalidosError);
      expect((erro as DadosProfissionalInvalidosError).erros).toEqual([
        { campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS },
      ]);
    }
    const nomes = await ambiente.poolAdmin.query(
      "select count(*)::int as n from profissional where nome_exibicao = 'Recusada'",
    );
    expect(nomes.rows[0]).toEqual({ n: 0 });
  });

  it('listagem: só ativos, em ordem de nome, com total; consulta de inativo é 404 para não administrador', async () => {
    const inativo = await criar.executar(
      BARBEARIA_A,
      entradaDe({ nomeExibicao: 'Zé Inativo', ativo: false }),
    );
    const pagina = await listar.executar(BARBEARIA_A, { pagina: 1, tamanho: 20 }, 'cliente');
    expect(pagina.itens.every((p) => p.ativo)).toBe(true);
    expect(pagina.itens.map((p) => p.id)).not.toContain(inativo.id);
    expect(pagina.total).toBe(pagina.itens.length);
    const nomes = pagina.itens.map((p) => p.nomeExibicao);
    expect(nomes).toEqual([...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')));

    await expect(consultar.executar(BARBEARIA_A, 'cliente', inativo.id)).rejects.toBeInstanceOf(
      ProfissionalNaoEncontradoError,
    );
    const admin = await consultar.executar(BARBEARIA_A, 'administrador', inativo.id);
    expect(admin.ativo).toBe(false);
    expect(admin.contaAssociada).toBe(false);
  });

  it('vazamento: nenhuma linha de outra barbearia em profissional nem em profissional_servico', async () => {
    await criar.executar(
      BARBEARIA_B,
      entradaDe({ nomeExibicao: 'Bia Outra', servicoIds: [servicoB] }),
    );
    for (const tabela of ['profissional', 'profissional_servico']) {
      const r = await medirVazamento(executor, BARBEARIA_A, tabela);
      expect(houveVazamento(r)).toBe(false);
    }
  });

  it('a barbearia B não enxerga o profissional da A pelo caso de uso (404)', async () => {
    const daA = await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Só da A' }));
    await expect(consultar.executar(BARBEARIA_B, 'administrador', daA.id)).rejects.toBeInstanceOf(
      ProfissionalNaoEncontradoError,
    );
  });

  it('FK composta: serviço de outra barbearia não liga a profissional daqui (23503)', async () => {
    const p = await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Liga Servico' }));
    const erro = await capturarErro(
      comoAplicacao(
        BARBEARIA_A,
        'insert into profissional_servico (tenant_id, profissional_id, servico_id, criado_em) values ($1, $2, $3, now())',
        [BARBEARIA_A, p.id, servicoB],
      ),
    );
    expect(codigoDoErro(erro)).toBe(FK_VIOLADA);
  });

  it('FK composta: profissional de outra barbearia não recebe serviço daqui (23503)', async () => {
    const daB = await criar.executar(BARBEARIA_B, entradaDe({ nomeExibicao: 'Da B' }));
    const erro = await capturarErro(
      comoAplicacao(
        BARBEARIA_A,
        'insert into profissional_servico (tenant_id, profissional_id, servico_id, criado_em) values ($1, $2, $3, now())',
        [BARBEARIA_A, daB.id, servicoA],
      ),
    );
    expect(codigoDoErro(erro)).toBe(FK_VIOLADA);
  });

  it('FK composta: conta_id sem vínculo na barbearia não é aceita (23503)', async () => {
    const erro = await capturarErro(
      comoAplicacao(
        BARBEARIA_A,
        'insert into profissional (tenant_id, nome_exibicao, ativo, conta_id, criado_em, atualizado_em) values ($1, $2, true, $3, now(), now())',
        [BARBEARIA_A, 'Sem vinculo', contaSemVinculo],
      ),
    );
    expect(codigoDoErro(erro)).toBe(FK_VIOLADA);
  });

  it('unique parcial: uma conta só para um profissional da barbearia (23505); conta nula repete', async () => {
    const primeiro = await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Com conta' }));
    await comoAplicacao(
      BARBEARIA_A,
      'update profissional set conta_id = $2, atualizado_em = now() where id = $1',
      [primeiro.id, contaComVinculo],
    );
    const segundo = await criar.executar(
      BARBEARIA_A,
      entradaDe({ nomeExibicao: 'Também com conta' }),
    );
    const erro = await capturarErro(
      comoAplicacao(
        BARBEARIA_A,
        'update profissional set conta_id = $2, atualizado_em = now() where id = $1',
        [segundo.id, contaComVinculo],
      ),
    );
    expect(codigoDoErro(erro)).toBe(UNICA_VIOLADA);
    // Sem conta, vários profissionais convivem (o índice é parcial).
    await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Sem conta 1' }));
    await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Sem conta 2' }));
  });

  it('CHECK: nome vazio ou só com espaços não entra (23514)', async () => {
    const erro = await capturarErro(
      comoAplicacao(
        BARBEARIA_A,
        'insert into profissional (tenant_id, nome_exibicao, ativo, criado_em, atualizado_em) values ($1, $2, true, now(), now())',
        [BARBEARIA_A, '   '],
      ),
    );
    expect(codigoDoErro(erro)).toBe(CHECK_VIOLADA);
  });

  it('RLS: inserir com tenant de outra barbearia no contexto de A é negado (42501)', async () => {
    const erro = await capturarErro(
      comoAplicacao(
        BARBEARIA_A,
        'insert into profissional (tenant_id, nome_exibicao, ativo, criado_em, atualizado_em) values ($1, $2, true, now(), now())',
        [BARBEARIA_B, 'Intrusa'],
      ),
    );
    expect(codigoDoErro(erro)).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  describe('grants: a aplicação não apaga profissional e só altera colunas editáveis', () => {
    it('sem DELETE em profissional (42501)', async () => {
      const p = await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Nao Apagar' }));
      const erro = await capturarErro(
        comoAplicacao(BARBEARIA_A, 'delete from profissional where id = $1', [p.id]),
      );
      expect(codigoDoErro(erro)).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it('sem UPDATE de tenant_id nem de criado_em (42501)', async () => {
      const p = await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Colunas Fixas' }));
      for (const coluna of ['tenant_id', 'criado_em']) {
        const valor = coluna === 'tenant_id' ? BARBEARIA_B : new Date('2020-01-01T00:00:00Z');
        const erro = await capturarErro(
          comoAplicacao(BARBEARIA_A, `update profissional set ${coluna} = $2 where id = $1`, [
            p.id,
            valor,
          ]),
        );
        expect(codigoDoErro(erro)).toBe(PRIVILEGIO_INSUFICIENTE);
      }
    });

    it('UPDATE de nome_exibicao e ativo é permitido', async () => {
      const p = await criar.executar(BARBEARIA_A, entradaDe({ nomeExibicao: 'Editavel' }));
      await expect(
        comoAplicacao(BARBEARIA_A, 'update profissional set nome_exibicao = $2 where id = $1', [
          p.id,
          'Editada',
        ]),
      ).resolves.toBeUndefined();
    });

    it('profissional_servico: sem UPDATE (42501), mas DELETE segue permitido', async () => {
      const p = await criar.executar(
        BARBEARIA_A,
        entradaDe({
          nomeExibicao: 'Ligacao',
          servicoIds: [servicoA],
        }),
      );
      const erro = await capturarErro(
        comoAplicacao(
          BARBEARIA_A,
          'update profissional_servico set servico_id = $2 where profissional_id = $1',
          [p.id, servicoA],
        ),
      );
      expect(codigoDoErro(erro)).toBe(PRIVILEGIO_INSUFICIENTE);
      await expect(
        comoAplicacao(BARBEARIA_A, 'delete from profissional_servico where profissional_id = $1', [
          p.id,
        ]),
      ).resolves.toBeUndefined();
    });
  });

  it('sensibilidade: com a RLS desligada, a verificação de vazamento PRECISA acusar', async () => {
    await ambiente.poolAdmin.query('alter table profissional disable row level security');
    try {
      const r = await medirVazamento(executor, BARBEARIA_A, 'profissional');
      expect(houveVazamento(r)).toBe(true);
    } finally {
      await ambiente.poolAdmin.query('alter table profissional enable row level security');
    }
    await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
  });
});
