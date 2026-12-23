import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { RepositorioVinculoPostgres } from '../modules/identidade-acesso/infrastructure/repositorio-vinculo-postgres.js';
import { auditoria } from './esquema/auditoria.js';
import { vinculo } from './esquema/vinculo.js';
import {
  ContaInvalidaError,
  ExecutorTransacionalPostgres,
} from './executor-transacional-postgres.js';

// Dados FICTÍCIOS. Duas contas (A, B) e uma inativa (C) em três barbearias (X, Y ativas; Z inativa).
const BARBEARIA_X = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_Y = '22222222-2222-4222-8222-222222222222';
const BARBEARIA_Z = '33333333-3333-4333-8333-333333333333';

/** Captura a falha de uma promessa (ou falha o teste se ela resolver). */
async function capturarErro(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa;
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava falha, mas a operação foi concluída');
}

/** Código SQLSTATE do erro, procurado na cadeia de `cause` (o Drizzle embrulha o erro do driver). */
function codigoDoErro(erro: unknown): string | undefined {
  let atual: unknown = erro;
  for (
    let profundidade = 0;
    profundidade < 5 && typeof atual === 'object' && atual;
    profundidade++
  ) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) return codigo;
    atual = (atual as { cause?: unknown }).cause;
  }
  return undefined;
}

describe('vínculo: isolamento de leitura por conta e escrita restrita (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let contaA: string;
  let contaB: string;
  let contaC: string;

  async function criarConta(nome: string, email: string): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      [nome, email, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function criarBarbearia(id: string, codigo: string, ativa: boolean): Promise<void> {
    await ambiente.poolAdmin.query(
      'insert into barbearia (id, nome, codigo_entrada, fuso_horario, ativa) values ($1, $2, $3, $4, $5)',
      [id, `Barbearia ${codigo}`, codigo, 'UTC', ativa],
    );
  }

  async function criarVinculo(
    barbearia: string,
    conta: string,
    papel: 'cliente' | 'barbeiro' | 'administrador',
    ativo = true,
  ): Promise<void> {
    await ambiente.poolAdmin.query(
      'insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em) values ($1, $2, $3, $4, now(), now())',
      [barbearia, conta, papel, ativo],
    );
  }

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
    pool.on('error', () => undefined);
    executor = new ExecutorTransacionalPostgres(pool);

    contaA = await criarConta('Ana Ficticia', 'ana.isolamento@exemplo.invalid');
    contaB = await criarConta('Bia Ficticia', 'bia.isolamento@exemplo.invalid');
    contaC = await criarConta('Caio Ficticio', 'caio.isolamento@exemplo.invalid');
    await criarBarbearia(BARBEARIA_X, 'XXXX2345', true);
    await criarBarbearia(BARBEARIA_Y, 'YYYY2345', true);
    await criarBarbearia(BARBEARIA_Z, 'ZZZZ2345', false);
    // 2 contas x 2 barbearias ativas (mais A em Z, inativa, e C inativo em X).
    await criarVinculo(BARBEARIA_X, contaA, 'administrador');
    await criarVinculo(BARBEARIA_Y, contaA, 'cliente');
    await criarVinculo(BARBEARIA_X, contaB, 'barbeiro');
    await criarVinculo(BARBEARIA_Y, contaB, 'administrador');
    await criarVinculo(BARBEARIA_Z, contaA, 'administrador');
    await criarVinculo(BARBEARIA_X, contaC, 'cliente', false);
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  describe('política de leitura por conta', () => {
    it('comConta(A) enxerga só os vínculos de A (nas três barbearias), nunca os de B ou C', async () => {
      const linhas = await executor.comConta(contaA, (tx) =>
        tx.select({ contaId: vinculo.contaId, tenantId: vinculo.tenantId }).from(vinculo),
      );

      expect(linhas).toHaveLength(3);
      expect(linhas.every((l) => l.contaId === contaA)).toBe(true);
      expect(linhas.map((l) => l.tenantId).sort()).toEqual(
        [BARBEARIA_X, BARBEARIA_Y, BARBEARIA_Z].sort(),
      );
    });

    it('comConta(B) enxerga só os vínculos de B', async () => {
      const linhas = await executor.comConta(contaB, (tx) =>
        tx.select({ contaId: vinculo.contaId }).from(vinculo),
      );

      expect(linhas.map((l) => l.contaId)).toEqual([contaB, contaB]);
    });

    it('comBarbearia(X) não vaza vínculos de outra barbearia, mesmo com a conta de outra barbearia', async () => {
      const linhas = await executor.comBarbearia(BARBEARIA_X, (tx) =>
        tx.select({ tenantId: vinculo.tenantId, contaId: vinculo.contaId }).from(vinculo),
      );

      expect(linhas.every((l) => l.tenantId === BARBEARIA_X)).toBe(true);
      expect(linhas.map((l) => l.contaId).sort()).toEqual([contaA, contaB, contaC].sort());
    });

    it('semBarbearia não vê nenhum vínculo; a conta de uma transação não persiste na seguinte', async () => {
      await executor.comConta(contaA, (tx) => tx.select().from(vinculo));

      const semNada = await executor.semBarbearia((tx) => tx.select().from(vinculo));

      expect(semNada).toEqual([]);
    });

    it('comConta com UUID inválido é recusado antes do banco (inclusive texto de injeção)', async () => {
      for (const valor of ['nao-e-um-uuid', '', `${contaA}'--`]) {
        await expect(
          executor.comConta(valor, (tx) => tx.select().from(vinculo)),
        ).rejects.toBeInstanceOf(ContaInvalidaError);
      }
    });

    it('comConta não altera vínculo alheio nem o próprio (escrita exige a barbearia)', async () => {
      const alheio = await executor.comConta(contaA, (tx) =>
        tx
          .update(vinculo)
          .set({ papel: 'administrador', atualizadoEm: new Date() })
          .where(eq(vinculo.contaId, contaB))
          .returning({ id: vinculo.id }),
      );
      const proprio = await executor.comConta(contaA, (tx) =>
        tx
          .update(vinculo)
          .set({ papel: 'barbeiro', atualizadoEm: new Date() })
          .where(eq(vinculo.contaId, contaA))
          .returning({ id: vinculo.id }),
      );

      expect(alheio).toEqual([]);
      expect(proprio).toEqual([]);
      const papeis = await ambiente.poolAdmin.query<{ conta_id: string; papel: string }>(
        'select conta_id, papel from vinculo where tenant_id = $1 order by conta_id',
        [BARBEARIA_Y],
      );
      expect(papeis.rows.find((l) => l.conta_id === contaB)?.papel).toBe('administrador');
    });
  });

  describe('RepositorioVinculoPostgres.buscarAtivo (base da guarda de barbearia)', () => {
    const repositorio = () => new RepositorioVinculoPostgres(executor);

    it('devolve o vínculo ativo numa barbearia ativa', async () => {
      await expect(repositorio().buscarAtivo(contaA, BARBEARIA_X)).resolves.toEqual({
        id: expect.any(String),
        papel: 'administrador',
      });
    });

    it('vínculo inativo é indistinguível de "sem vínculo" (undefined)', async () => {
      await expect(repositorio().buscarAtivo(contaC, BARBEARIA_X)).resolves.toBeUndefined();
    });

    it('barbearia inativa com vínculo ativo é undefined (vira 403 na guarda)', async () => {
      await expect(repositorio().buscarAtivo(contaA, BARBEARIA_Z)).resolves.toBeUndefined();
    });

    it('barbearia inexistente é undefined, igual às demais recusas', async () => {
      await expect(repositorio().buscarAtivo(contaA, randomUUID())).resolves.toBeUndefined();
    });
  });

  describe('auditoria e vínculo: sem UPDATE/DELETE indevido para corteo_app', () => {
    let registroAuditoria: string;

    beforeAll(async () => {
      const r = await ambiente.poolAdmin.query<{ id: string }>(
        `insert into auditoria (tenant_id, grupo, acao, ator_tipo, alvo_tipo, alvo_id, ocorrida_em)
         values ($1, 'acesso', 'vinculo.criado', 'cli', 'vinculo', $2, now()) returning id`,
        [BARBEARIA_X, randomUUID()],
      );
      registroAuditoria = r.rows[0]!.id;
    });

    it('corteo_app insere e lê auditoria da própria barbearia', async () => {
      const inseridas = await executor.comBarbearia(BARBEARIA_X, (tx) =>
        tx
          .insert(auditoria)
          .values({
            tenantId: BARBEARIA_X,
            grupo: 'acesso',
            acao: 'vinculo.criado',
            atorTipo: 'cli',
            alvoTipo: 'vinculo',
            alvoId: randomUUID(),
            ocorridaEm: new Date(),
          })
          .returning({ id: auditoria.id }),
      );
      expect(inseridas).toHaveLength(1);
    });

    it('corteo_app não altera nem apaga auditoria (permissão negada, 42501)', async () => {
      const alterar = await capturarErro(
        executor.comBarbearia(BARBEARIA_X, (tx) =>
          tx
            .update(auditoria)
            .set({ grupo: 'alterado' })
            .where(eq(auditoria.id, registroAuditoria)),
        ),
      );
      const apagar = await capturarErro(
        executor.comBarbearia(BARBEARIA_X, (tx) =>
          tx.delete(auditoria).where(eq(auditoria.id, registroAuditoria)),
        ),
      );

      expect(codigoDoErro(alterar)).toBe('42501');
      expect(codigoDoErro(apagar)).toBe('42501');
      const intacta = await ambiente.poolAdmin.query<{ grupo: string }>(
        'select grupo from auditoria where id = $1',
        [registroAuditoria],
      );
      expect(intacta.rows[0]?.grupo).toBe('acesso');
    });

    it('corteo_app não apaga vínculo (permissão negada, 42501)', async () => {
      const apagar = await capturarErro(
        executor.comBarbearia(BARBEARIA_X, (tx) =>
          tx.delete(vinculo).where(eq(vinculo.contaId, contaA)),
        ),
      );

      expect(codigoDoErro(apagar)).toBe('42501');
    });

    it('corteo_app não troca a conta de um vínculo (coluna conta_id não concedida, 42501)', async () => {
      const trocar = await capturarErro(
        executor.comBarbearia(BARBEARIA_X, (tx) =>
          tx.update(vinculo).set({ contaId: contaB }).where(eq(vinculo.contaId, contaA)),
        ),
      );

      expect(codigoDoErro(trocar)).toBe('42501');
    });

    it('corteo_app altera papel e estado do vínculo da própria barbearia (controle positivo)', async () => {
      const alterados = await executor.comBarbearia(BARBEARIA_X, (tx) =>
        tx
          .update(vinculo)
          .set({ papel: 'barbeiro', atualizadoEm: new Date() })
          .where(eq(vinculo.contaId, contaC))
          .returning({ id: vinculo.id }),
      );

      expect(alterados).toHaveLength(1);
    });
  });
});
