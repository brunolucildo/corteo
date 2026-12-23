import { randomInt, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { vinculo } from '../../../infrastructure/esquema/vinculo.js';
import { GarantirVinculoBarbeiro } from '../application/garantir-vinculo-barbeiro.js';
import { ListarAuditoriaAcesso } from '../application/listar-auditoria-acesso.js';
import { VinculoDoBarbeiroPostgres } from './repositorio-vinculo-postgres.js';
import { LeituraAuditoriaAcessoPostgres } from './leitura-auditoria-acesso-postgres.js';

// Dados FICTÍCIOS. Barbearias X e Y (Y só para o isolamento); contas de nome e e-mail fictícios.
const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const NOME_PESSOA = 'Pessoa Ficticia Sentinela';

function codigoAleatorio(): string {
  let codigo = '';
  for (let i = 0; i < 8; i++) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return codigo;
}

async function capturarErro(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa;
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava falha, mas a operação foi concluída');
}

describe('GarantirVinculoBarbeiro e auditoria de acesso (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let garantirBarbeiro: GarantirVinculoBarbeiro;
  let listar: ListarAuditoriaAcesso;
  const relogio = new RelogioFixo();

  async function novaBarbearia(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Auditoria Ficticia', $1, 'UTC', true) returning id`,
      [codigoAleatorio()],
    );
    return r.rows[0]!.id;
  }

  async function novaConta(nome = NOME_PESSOA): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      [nome, `aud.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function vincular(
    barbearia: string,
    conta: string,
    papel: 'cliente' | 'barbeiro' | 'administrador',
    ativo = true,
  ): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, $3, $4, now(), now()) returning id`,
      [barbearia, conta, papel, ativo],
    );
    return r.rows[0]!.id;
  }

  function em(instante: string): void {
    relogio.definir(new Date(instante));
  }

  function pedido(barbearia: string, conta: string, ator: string) {
    return { contaId: conta, barbeariaId: barbearia, atorContaId: ator };
  }

  beforeAll(async () => {
    em('2026-12-23T12:00:00.000Z');
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    pool.on('error', () => undefined);
    executor = new ExecutorTransacionalPostgres(pool);
    garantirBarbeiro = new GarantirVinculoBarbeiro(new VinculoDoBarbeiroPostgres(), relogio);
    listar = new ListarAuditoriaAcesso(new LeituraAuditoriaAcessoPostgres(executor));
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  describe('GarantirVinculoBarbeiro dentro da transação de quem chama', () => {
    /** Ator administrador ativo na barbearia (o caso de uso reconfirma isso sob trava). */
    async function novoAdministrador(barbearia: string): Promise<string> {
      const ator = await novaConta();
      await vincular(barbearia, ator, 'administrador');
      return ator;
    }

    it('confirma vínculo e auditoria juntos quando a transação de quem chama termina bem', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const conta = await novaConta();

      const resultado = await executor.comBarbearia(barbearia, (tx) =>
        garantirBarbeiro.executar(tx, pedido(barbearia, conta, ator)),
      );

      expect(resultado).toBe('garantido');
      const linhas = await ambiente.poolAdmin.query<{ id: string; papel: string; ativo: boolean }>(
        'select id, papel, ativo from vinculo where conta_id = $1 and tenant_id = $2',
        [conta, barbearia],
      );
      expect(linhas.rows).toEqual([expect.objectContaining({ papel: 'barbeiro', ativo: true })]);
      expect(await auditoriaDoVinculo(linhas.rows[0]!.id)).toBe(1);
    });

    it('rollback da transação de quem chama desfaz o vínculo e a auditoria juntos', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const conta = await novaConta();
      let vinculoCriado: string | undefined;

      const erro = await capturarErro(
        executor.comBarbearia(barbearia, async (tx) => {
          const resultado = await garantirBarbeiro.executar(tx, pedido(barbearia, conta, ator));
          expect(resultado).toBe('garantido');
          const linha = await tx
            .select({ id: vinculo.id })
            .from(vinculo)
            .where(eq(vinculo.contaId, conta));
          vinculoCriado = linha[0]?.id;
          // Quem chama falha depois de criar: tudo tem que sumir.
          throw new Error('falha depois da criação do vínculo');
        }),
      );

      expect((erro as Error).message).toBe('falha depois da criação do vínculo');
      expect(vinculoCriado).toBeDefined();
      expect(await contarVinculos(conta)).toBe(0);
      expect(await auditoriaDoVinculo(vinculoCriado!)).toBe(0);
    });

    it('barbeiro inativo é reativado e a reativação é auditada (vinculo.ativado)', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const conta = await novaConta();
      const existente = await vincular(barbearia, conta, 'barbeiro', false);

      const resultado = await executor.comBarbearia(barbearia, (tx) =>
        garantirBarbeiro.executar(tx, pedido(barbearia, conta, ator)),
      );

      expect(resultado).toBe('garantido');
      const linhas = await ambiente.poolAdmin.query<{ papel: string; ativo: boolean }>(
        'select papel, ativo from vinculo where id = $1',
        [existente],
      );
      expect(linhas.rows).toEqual([{ papel: 'barbeiro', ativo: true }]);
      expect(await contarVinculos(conta)).toBe(1);
      expect(await acoesDoVinculo(existente)).toEqual(['vinculo.ativado']);
    });

    it('barbeiro ativo fica como está: garantido, sem auditoria', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const conta = await novaConta();
      const existente = await vincular(barbearia, conta, 'barbeiro', true);

      const resultado = await executor.comBarbearia(barbearia, (tx) =>
        garantirBarbeiro.executar(tx, pedido(barbearia, conta, ator)),
      );

      expect(resultado).toBe('garantido');
      expect(await acoesDoVinculo(existente)).toEqual([]);
    });

    it.each([
      ['cliente', 'cliente', true],
      ['administrador', 'administrador', true],
      ['cliente inativo', 'cliente', false],
    ] as const)(
      'recusa quando a conta é de outro papel (%s): papel_incompativel, nada muda e a transação segue usável',
      async (_nome, papel, ativo) => {
        const barbearia = await novaBarbearia();
        const ator = await novoAdministrador(barbearia);
        const conta = await novaConta();
        const existente = await vincular(barbearia, conta, papel, ativo);
        const antes = await ambiente.poolAdmin.query<{ papel: string; ativo: boolean }>(
          'select papel, ativo from vinculo where id = $1',
          [existente],
        );

        const { resultado, depois } = await executor.comBarbearia(barbearia, async (tx) => {
          const r = await garantirBarbeiro.executar(tx, pedido(barbearia, conta, ator));
          // A transação continua utilizável depois da recusa: uma consulta comum funciona.
          const linhas = await tx
            .select({ id: vinculo.id })
            .from(vinculo)
            .where(eq(vinculo.contaId, conta));
          return { resultado: r, depois: linhas.length };
        });

        expect(resultado).toBe('papel_incompativel');
        expect(depois).toBe(1);
        const linhas = await ambiente.poolAdmin.query<{ papel: string; ativo: boolean }>(
          'select papel, ativo from vinculo where id = $1',
          [existente],
        );
        expect(linhas.rows).toEqual(antes.rows);
        expect(await contarVinculos(conta)).toBe(1);
        expect(await auditoriaDoVinculo(existente)).toBe(0);
      },
    );

    it('ator que não é administrador ativo: ator_sem_permissao, nada é criado nem auditado', async () => {
      const barbearia = await novaBarbearia();
      const atorCliente = await novaConta();
      await vincular(barbearia, atorCliente, 'cliente');
      const conta = await novaConta();

      const resultado = await executor.comBarbearia(barbearia, (tx) =>
        garantirBarbeiro.executar(tx, pedido(barbearia, conta, atorCliente)),
      );

      expect(resultado).toBe('ator_sem_permissao');
      expect(await contarVinculos(conta)).toBe(0);
      expect(await auditoriaDaBarbearia(barbearia)).toBe(0);
    });
  });

  describe('auditoria de acesso (GET /v1/acessos/auditoria)', () => {
    it('lista só o grupo acesso da própria barbearia, do mais novo para o mais antigo, com paginação', async () => {
      const barbearia = await novaBarbearia();
      const outra = await novaBarbearia();
      const ator = await novaConta();

      // Três registros em instantes distintos, na barbearia; um de outro grupo; um de outra barbearia.
      await inserirAuditoria(barbearia, 'acesso', 'vinculo.criado', '2026-12-23T10:00:00Z', ator);
      await inserirAuditoria(
        barbearia,
        'acesso',
        'vinculo.papel_alterado',
        '2026-12-23T11:00:00Z',
        ator,
      );
      await inserirAuditoria(
        barbearia,
        'acesso',
        'vinculo.desativado',
        '2026-12-23T12:00:00Z',
        ator,
      );
      await inserirAuditoria(
        barbearia,
        'outro-grupo',
        'coisa.qualquer',
        '2026-12-23T13:00:00Z',
        ator,
      );
      await inserirAuditoria(outra, 'acesso', 'vinculo.criado', '2026-12-23T14:00:00Z', ator);

      const pagina1 = await listar.executar(barbearia, { pagina: 1, tamanho: 2 });
      expect(pagina1.total).toBe(3);
      expect(pagina1.pagina).toBe(1);
      expect(pagina1.tamanho).toBe(2);
      expect(pagina1.itens.map((i) => i.acao)).toEqual([
        'vinculo.desativado',
        'vinculo.papel_alterado',
      ]);

      const pagina2 = await listar.executar(barbearia, { pagina: 2, tamanho: 2 });
      expect(pagina2.itens.map((i) => i.acao)).toEqual(['vinculo.criado']);

      // Nada do outro grupo nem da outra barbearia aparece em nenhuma página.
      const todas = [...pagina1.itens, ...pagina2.itens];
      expect(todas.map((i) => i.acao)).not.toContain('coisa.qualquer');
      expect(todas.every((i) => i.alvoTipo === 'vinculo')).toBe(true);
    });

    it('registro de criação de barbeiro não traz dado pessoal (só ids, ação e papéis)', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novaConta(`Ator ${NOME_PESSOA}`);
      await vincular(barbearia, ator, 'administrador');
      const conta = await novaConta(`Alvo ${NOME_PESSOA}`);
      await executor.comBarbearia(barbearia, (tx) =>
        garantirBarbeiro.executar(tx, pedido(barbearia, conta, ator)),
      );
      const vinculoDaConta = await ambiente.poolAdmin.query<{ id: string }>(
        'select id from vinculo where conta_id = $1 and tenant_id = $2',
        [conta, barbearia],
      );

      const { itens } = await listar.executar(barbearia, { pagina: 1, tamanho: 10 });
      const registro = itens.find((i) => i.alvoId === vinculoDaConta.rows[0]!.id);

      expect(registro).toMatchObject({
        acao: 'vinculo.criado',
        atorTipo: 'conta',
        atorContaId: ator,
        alvoTipo: 'vinculo',
        detalhes: { papelNovo: 'barbeiro' },
      });
      expect(Object.keys(registro!.detalhes ?? {}).sort()).toEqual(['papelNovo']);
      expect(JSON.stringify(registro)).not.toContain(NOME_PESSOA);
      expect(JSON.stringify(registro)).not.toMatch(/exemplo\.invalid/);
    });

    it('paginação pede tamanho dentro do limite e devolve total', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novaConta();
      for (let i = 0; i < 5; i++) {
        await inserirAuditoria(
          barbearia,
          'acesso',
          'vinculo.criado',
          `2026-12-23T0${i}:00:00Z`,
          ator,
        );
      }

      const pagina = await listar.executar(barbearia, { pagina: 3, tamanho: 2 });

      expect(pagina.total).toBe(5);
      expect(pagina.itens).toHaveLength(1);
    });
  });

  async function auditoriaDoVinculo(vinculoId: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from auditoria where alvo_id = $1',
      [vinculoId],
    );
    return r.rows[0]!.n;
  }

  async function acoesDoVinculo(vinculoId: string): Promise<string[]> {
    const r = await ambiente.poolAdmin.query<{ acao: string }>(
      'select acao from auditoria where alvo_id = $1 order by ocorrida_em',
      [vinculoId],
    );
    return r.rows.map((linha) => linha.acao);
  }

  /** Quantos registros de auditoria a barbearia tem (todos os grupos). */
  async function auditoriaDaBarbearia(barbearia: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from auditoria where tenant_id = $1',
      [barbearia],
    );
    return r.rows[0]!.n;
  }

  async function contarVinculos(conta: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from vinculo where conta_id = $1',
      [conta],
    );
    return r.rows[0]!.n;
  }

  /** Registro de auditoria inserido pelo papel administrativo (cenário), com instante fixo. */
  async function inserirAuditoria(
    barbearia: string,
    grupo: string,
    acao: string,
    instante: string,
    ator: string,
  ): Promise<void> {
    await ambiente.poolAdmin.query(
      `insert into auditoria (tenant_id, grupo, acao, ator_tipo, ator_conta_id, alvo_tipo, alvo_id, detalhes, ocorrida_em)
       values ($1, $2, $3, 'conta', $4, 'vinculo', $5, '{"papelNovo":"cliente"}', $6)`,
      [barbearia, grupo, acao, ator, randomUUID(), instante],
    );
  }
});
