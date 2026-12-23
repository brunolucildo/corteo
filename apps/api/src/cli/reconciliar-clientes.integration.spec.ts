import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASTA_MIGRATIONS,
  subirAmbienteBanco,
  type AmbienteBanco,
} from '../../test/ambiente-banco.js';
import { executarReconciliarClientes } from './reconciliar-clientes.js';
import { sanearNomeDeConta } from '../modules/clientes/domain/nome-de-conta.js';

// Dados FICTÍCIOS. Spec 0009, R4: a migration 0013 e a CLI `cliente:reconciliar` sobre uma base que já tem
// vínculos (ativos, inativos e de outros papéis). Base montada com as migrations ANTERIORES (0000 a 0011), depois
// vínculos, depois 0012 e 0013 executadas como papel administrativo.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';

interface EntradaJournal {
  idx: number;
  tag: string;
  when: number;
}

function journal(): EntradaJournal[] {
  const dados = JSON.parse(
    readFileSync(join(PASTA_MIGRATIONS, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: EntradaJournal[] };
  return dados.entries;
}

function sqlDaMigration(tag: string): string {
  return readFileSync(join(PASTA_MIGRATIONS, `${tag}.sql`), 'utf8');
}

describe('clientes: migration 0013 e CLI de reconciliação (PostgreSQL real, spec 0009 R4)', () => {
  let ambiente: AmbienteBanco;

  /** Antes de 0012: 0000 a 0011, na ordem do journal (sem 0012 e 0013). */
  async function aplicarAnteriores(): Promise<void> {
    for (const entrada of journal().filter((e) => e.idx < 12)) {
      await ambiente.poolAdmin.query(sqlDaMigration(entrada.tag));
    }
  }

  async function conta(nome: string): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      [nome, `reconc.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function vincular(barbearia: string, contaId: string, papel: string, ativo = true) {
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, $3, $4, now(), now())`,
      [barbearia, contaId, papel, ativo],
    );
  }

  async function clientesDaConta(contaId: string) {
    const r = await ambiente.poolAdmin.query<{
      id: string;
      tenant_id: string;
      nome: string;
      ativo: boolean;
    }>('select id, tenant_id, nome, ativo from cliente where conta_id = $1', [contaId]);
    return r.rows;
  }

  async function total(sql: string, valores: unknown[] = []): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: string }>(sql, valores);
    return Number(r.rows[0]!.n);
  }

  let contaClienteAtivo: string;
  let contaClienteInativo: string;
  let contaBarbeiro: string;
  let contaAdministrador: string;
  let contaClienteB: string;
  let contaNomeLongo: string;
  let contaNfd: string;
  let contaSoTabulacao: string;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco({ migrar: false });
    await aplicarAnteriores();

    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'America/Sao_Paulo'),
         ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );

    // Vínculos ANTES da migration: cliente ativo, cliente inativo, barbeiro, administrador e cliente em B.
    contaClienteAtivo = await conta('  Ana\u0301   Maria  ');
    await vincular(BARBEARIA_A, contaClienteAtivo, 'cliente');
    contaClienteInativo = await conta('Bruno Inativo Ficticio');
    await vincular(BARBEARIA_A, contaClienteInativo, 'cliente', false);
    contaBarbeiro = await conta('Carla Barbeira Ficticia');
    await vincular(BARBEARIA_A, contaBarbeiro, 'barbeiro');
    contaAdministrador = await conta('Dani Admin Ficticia');
    await vincular(BARBEARIA_A, contaAdministrador, 'administrador');
    contaClienteB = await conta('Eva Cliente B Ficticia');
    await vincular(BARBEARIA_B, contaClienteB, 'cliente');
    // O banco já limita a conta a 120 caracteres; o limite do cadastro (120) é exercitado no limite exato.
    contaNomeLongo = await conta('X'.repeat(120));
    await vincular(BARBEARIA_A, contaNomeLongo, 'cliente');
    contaNfd = await conta('Jose\u0301\t  da   Silva ');
    await vincular(BARBEARIA_A, contaNfd, 'cliente');
    contaSoTabulacao = await conta('\t');
    await vincular(BARBEARIA_A, contaSoTabulacao, 'cliente');

    // Migrations 0012 e 0013, como o Drizzle as aplicaria (SQL do arquivo, papel administrativo).
    await ambiente.poolAdmin.query(sqlDaMigration('0012_tabela_cliente'));
    await ambiente.poolAdmin.query(sqlDaMigration('0013_reconciliacao_clientes'));
  });

  afterAll(async () => {
    await ambiente?.parar();
  });

  it('journal: 0013 tem `when` maior que 0011 (senão o Drizzle a pula em silêncio)', () => {
    const entradas = journal();
    const porTag = new Map(entradas.map((e) => [e.tag, e.when]));
    expect(porTag.get('0013_reconciliacao_clientes')!).toBeGreaterThan(
      porTag.get('0011_tabelas_horarios')!,
    );
    expect(porTag.get('0012_tabela_cliente')!).toBeLessThan(
      porTag.get('0013_reconciliacao_clientes')!,
    );
    const whens = entradas.map((e) => e.when);
    expect(whens).toEqual([...whens].sort((a, b) => a - b));
  });

  it('cria um cadastro por vínculo de cliente (ativo, inativo e de outra barbearia); não cria para barbeiro nem administrador', async () => {
    expect((await clientesDaConta(contaClienteAtivo)).map((c) => c.tenant_id)).toEqual([
      BARBEARIA_A,
    ]);
    expect((await clientesDaConta(contaClienteInativo)).map((c) => c.tenant_id)).toEqual([
      BARBEARIA_A,
    ]);
    expect((await clientesDaConta(contaClienteB)).map((c) => c.tenant_id)).toEqual([BARBEARIA_B]);
    expect(await clientesDaConta(contaBarbeiro)).toEqual([]);
    expect(await clientesDaConta(contaAdministrador)).toEqual([]);
  });

  it('o cadastro nasce ATIVO, mesmo quando o vínculo é inativo (P10)', async () => {
    const [inativo] = await clientesDaConta(contaClienteInativo);
    expect(inativo?.ativo).toBe(true);
  });

  it('nome: NFC, espaços colapsados, aparado; limite de 120; conta com só tabulação não gera cadastro', async () => {
    const [ana] = await clientesDaConta(contaClienteAtivo);
    expect(ana?.nome).toBe('Aná Maria'.normalize('NFC'));
    const [jose] = await clientesDaConta(contaNfd);
    expect(jose?.nome).toBe('José da Silva'.normalize('NFC'));
    const [longo] = await clientesDaConta(contaNomeLongo);
    expect(longo?.nome).toHaveLength(120);
    expect(await clientesDaConta(contaSoTabulacao)).toEqual([]);
  });

  it('auditoria: um cliente.criado por cadastro criado pela migration, com ator_tipo cli e sem ator_conta_id', async () => {
    const criados = await total(
      `select count(*)::text as n from cliente c
         join auditoria a on a.alvo_id = c.id and a.tenant_id = c.tenant_id
        where a.grupo = 'clientes' and a.acao = 'cliente.criado' and a.alvo_tipo = 'cliente'
          and a.ator_tipo = 'cli' and a.ator_conta_id is null`,
    );
    const clientesTotal = await total('select count(*)::text as n from cliente');
    expect(criados).toBe(clientesTotal);
    // ativo, inativo, B, nome longo e NFD (a conta só com tabulação não gera cadastro).
    expect(clientesTotal).toBe(5);
  });

  it('a própria migration é idempotente: rodar o SQL de novo não cria nem audita nada', async () => {
    const antes = await total('select count(*)::text as n from cliente');
    const auditAntes = await total('select count(*)::text as n from auditoria');
    await ambiente.poolAdmin.query(sqlDaMigration('0013_reconciliacao_clientes'));
    expect(await total('select count(*)::text as n from cliente')).toBe(antes);
    expect(await total('select count(*)::text as n from auditoria')).toBe(auditAntes);
  });

  it('nome com controles: 0013 e CLI saneiam igual ao cadastro automático', async () => {
    const nome = 'Ana\tSilva\u0001\u007f\u0085\u00a0 Ficticia\r\n';
    const porMigration = await conta(nome);
    await vincular(BARBEARIA_A, porMigration, 'cliente');
    await ambiente.poolAdmin.query(sqlDaMigration('0013_reconciliacao_clientes'));
    const porCli = await conta(nome);
    await vincular(BARBEARIA_A, porCli, 'cliente');
    await executarReconciliarClientes(
      [],
      { DATABASE_ADMIN_URL: ambiente.urlAdmin },
      () => undefined,
    );

    expect(sanearNomeDeConta(nome)).toBe('Ana Silva Ficticia');
    for (const id of [porMigration, porCli]) {
      expect((await clientesDaConta(id)).map((c) => c.nome)).toEqual(['Ana Silva Ficticia']);
    }
  });

  describe('CLI cliente:reconciliar', () => {
    it('vínculo criado depois da migration (evento perdido): a CLI cria; a segunda execução cria 0', async () => {
      const saidas: string[] = [];
      const erros: string[] = [];
      const nomeSecreto = `Perdido Ficticio ${randomUUID()}`;
      const email = `perdido.${randomUUID()}@exemplo.invalid`;
      const perdido = await ambiente.poolAdmin.query<{ id: string }>(
        'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
        [nomeSecreto, email, '$argon2id$ficticio'],
      );
      await vincular(BARBEARIA_A, perdido.rows[0]!.id, 'cliente');

      const env = { DATABASE_ADMIN_URL: ambiente.urlAdmin };
      const primeira = await executarReconciliarClientes(
        [],
        env,
        (l) => saidas.push(l),
        (l) => erros.push(l),
      );
      expect(primeira).toBe(0);
      expect(saidas).toEqual(['Clientes criados: 1']);

      const segunda = await executarReconciliarClientes(
        [],
        env,
        (l) => saidas.push(l),
        (l) => erros.push(l),
      );
      expect(segunda).toBe(0);
      expect(saidas).toEqual(['Clientes criados: 1', 'Clientes criados: 0']);

      expect(erros).toEqual([]);
      const texto = [...saidas, ...erros].join('\n');
      expect(texto).not.toContain(nomeSecreto);
      expect(texto).not.toContain(email);
      expect(texto).not.toContain(perdido.rows[0]!.id);
      expect(await clientesDaConta(perdido.rows[0]!.id)).toHaveLength(1);
    });

    it('entrada inválida: saída 2 e uso impresso; sem DATABASE_ADMIN_URL: saída 1 sem vazar nada', async () => {
      const saidas: string[] = [];
      const erros: string[] = [];
      expect(
        await executarReconciliarClientes(
          ['--inexistente'],
          {},
          (l) => saidas.push(l),
          (l) => erros.push(l),
        ),
      ).toBe(2);
      expect(erros.join('\n')).toContain('Uso: cliente:reconciliar');

      const semUrl: string[] = [];
      expect(
        await executarReconciliarClientes(
          [],
          {},
          () => undefined,
          (l) => semUrl.push(l),
        ),
      ).toBe(1);
      expect(semUrl.join('\n')).toContain('DATABASE_ADMIN_URL');
    });

    it('falha de banco: saída 1, sem a mensagem do driver', async () => {
      const erros: string[] = [];
      const codigo = await executarReconciliarClientes(
        [],
        { DATABASE_ADMIN_URL: 'postgres://corteo_admin:senha-errada@127.0.0.1:1/inexistente' },
        () => undefined,
        (l) => erros.push(l),
      );
      expect(codigo).toBe(1);
      const texto = erros.join('\n');
      expect(texto).toContain('Falha de banco');
      expect(texto).not.toContain('senha-errada');
    });
  });
});
