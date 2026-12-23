import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gerarCpf, pontuarCpf } from '../../../../test/cpf-ficticio.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { medirVazamento } from '../../../../test/verificar-isolamento.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { PublicadorEventosEmProcesso } from '../../../infrastructure/publicador-eventos-em-processo.js';
import { LoggerJson } from '../../../shared/logger-json.js';
import { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { FusoDaBarbearia } from '../../../nucleo/barbearia/application/portas.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { ConsultarNomeDaConta } from '../../identidade-acesso/index.js';
import { AlterarCliente } from '../application/alterar-cliente.js';
import { ClienteNaoEncontradoError } from '../application/erros.js';
import { ConsultarCliente } from '../application/consultar-cliente.js';
import { CriarCliente } from '../application/criar-cliente.js';
import { GarantirClienteDaConta } from '../application/garantir-cliente-da-conta.js';
import { ListarClientes } from '../application/listar-clientes.js';
import { CpfRepetidoError, DadosClienteInvalidosError } from '../domain/erros.js';
import type { EntradaCliente } from '../domain/cliente.js';
import { RepositorioClientePostgres } from './repositorio-cliente-postgres.js';

// Dados FICTÍCIOS. Spec 0009 em PostgreSQL real, pelo papel da aplicação (corteo_app): catálogo, RLS, grants,
// FK composta, CHECKs, A×B, CPF, data no fuso da barbearia, auditoria, listagem e o consumidor do evento.
/**
 * Mesma consulta do adaptador de identidade-acesso (JOIN em vínculo; só o nome, e só com vínculo na
 * barbearia). O adaptador real é camada interna de outro módulo (depcruise), então não é importado; o
 * caminho real (entrada por código → evento → cadastro) é coberto pelo E2E da API.
 */
const leituraNomeDaContaSql: ConstructorParameters<typeof ConsultarNomeDaConta>[0] = {
  async ler(tx, barbeariaId, contaId) {
    const r = await tx.execute(
      sql`select c.nome from conta c
            join vinculo v on v.conta_id = c.id and v.tenant_id = ${barbeariaId}
           where c.id = ${contaId}`,
    );
    return (r.rows[0] as { nome?: string } | undefined)?.nome;
  },
};

const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const FK_VIOLADA = '23503';
const UNICA_VIOLADA = '23505';
const CHECK_VIOLADA = '23514';
const PRIVILEGIO_INSUFICIENTE = '42501';

/** SQLSTATE na cadeia de `cause` (o Drizzle embrulha o erro do driver). */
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

/** Fuso por barbearia (a porta real lê a tabela `barbearia`; aqui o valor é fixo por teste). */
class FusosFixos extends FusoDaBarbearia {
  constructor(private readonly porBarbearia: Record<string, string>) {
    super();
  }

  async ler(_tx: TransacaoBanco, barbeariaId: string): Promise<string | undefined> {
    return this.porBarbearia[barbeariaId];
  }
}

/** Entrada completa (o controller sempre passa as seis chaves; o que não vem fica `undefined`). */
function entrada(parcial: Partial<Record<keyof EntradaCliente, unknown>> = {}): EntradaCliente {
  return {
    nome: undefined,
    telefone: undefined,
    email: undefined,
    cpf: undefined,
    dataNascimento: undefined,
    ativo: undefined,
    ...parcial,
  };
}

/** Captura as linhas de erro do logger sem gravar nada no console. */
class LoggerCapturado extends LoggerJson {
  readonly erros: { mensagem: string; campos: Record<string, unknown> | undefined }[] = [];

  override registrar(
    nivel: 'info' | 'warn' | 'error',
    mensagem: string,
    campos?: Record<string, unknown>,
  ): void {
    if (nivel === 'error') this.erros.push({ mensagem, campos });
  }
}

describe('clientes: persistência, RLS, grants, FKs, CHECKs, CPF, fuso, auditoria e consumidor (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let repo: RepositorioClientePostgres;
  let criar: CriarCliente;
  let alterar: AlterarCliente;
  let listar: ListarClientes;
  let consultar: ConsultarCliente;
  let garantir: GarantirClienteDaConta;
  const relogio = new RelogioFixo(new Date('2026-12-22T12:00:00.000Z'));
  const fusos = new FusosFixos({ [BARBEARIA_A]: 'America/Sao_Paulo', [BARBEARIA_B]: 'UTC' });

  /** SQL como papel da aplicação, dentro da barbearia (com ROLLBACK quando falha). */
  async function comoAplicacao(barbearia: string, sql: string, valores: unknown[] = []) {
    const cliente = await pool.connect();
    try {
      await cliente.query('begin');
      await cliente.query("select set_config('app.tenant_id', $1, true)", [barbearia]);
      const r = await cliente.query(sql, valores);
      await cliente.query('commit');
      return r;
    } catch (erro) {
      await cliente.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async function criarConta(nome: string): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      [nome, `clientes.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function vincular(barbearia: string, conta: string, papel: string, ativo = true) {
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, $3, $4, now(), now())`,
      [barbearia, conta, papel, ativo],
    );
  }

  async function contar(sql: string, valores: unknown[] = []): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: string }>(sql, valores);
    return Number(r.rows[0]!.n);
  }

  const pedidoCriar = (
    barbeariaId: string,
    parcial: Partial<Record<keyof EntradaCliente, unknown>>,
  ) =>
    criar.executar({
      barbeariaId,
      atorContaId: CONTA_ADMIN,
      entrada: entrada({ nome: 'Pessoa Ficticia', ...parcial }),
    });

  let CONTA_ADMIN = '';

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    await ambiente.poolAdmin.query(
      `insert into barbearia (id, nome, codigo_entrada, fuso_horario) values
         ($1, 'Barbearia A Fictícia', 'AAAAAAAA', 'America/Sao_Paulo'),
         ($2, 'Barbearia B Fictícia', 'BBBBBBBB', 'UTC')`,
      [BARBEARIA_A, BARBEARIA_B],
    );
    CONTA_ADMIN = await criarConta('Administrador Ficticio');
    await vincular(BARBEARIA_A, CONTA_ADMIN, 'administrador');
    await vincular(BARBEARIA_B, CONTA_ADMIN, 'administrador');

    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 6 });
    executor = new ExecutorTransacionalPostgres(pool);
    repo = new RepositorioClientePostgres();
    const fusoDaConsulta = new ConsultarFusoDaBarbearia(fusos);
    criar = new CriarCliente(executor, repo, fusoDaConsulta, relogio);
    alterar = new AlterarCliente(executor, repo, fusoDaConsulta, relogio);
    listar = new ListarClientes(executor, repo);
    consultar = new ConsultarCliente(executor, repo);
    garantir = new GarantirClienteDaConta(
      executor,
      repo,
      new ConsultarNomeDaConta(leituraNomeDaContaSql),
      relogio,
    );
  });

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  describe('catálogo e RLS', () => {
    it('catálogo sem problemas: RLS ligada, política padrão, tenant_id presente', async () => {
      expect(await auditarCatalogo(ambiente.poolAdmin)).toEqual([]);
    });

    it('barbearia A não vê cliente de B (e vice-versa), e sem barbearia não vê nada', async () => {
      await pedidoCriar(BARBEARIA_A, { nome: 'Somente A' });
      await pedidoCriar(BARBEARIA_B, { nome: 'Somente B' });
      const naA = await listar.executar(BARBEARIA_A, { pagina: 1, tamanho: 50, estado: 'todos' });
      expect(naA.itens.map((i) => i.nome)).not.toContain('Somente B');
      const naB = await listar.executar(BARBEARIA_B, { pagina: 1, tamanho: 50, estado: 'todos' });
      expect(naB.itens.map((i) => i.nome)).not.toContain('Somente A');

      const vazamento = await medirVazamento(executor, BARBEARIA_A, 'cliente');
      expect(vazamento).toEqual({ linhasDeOutras: 0, linhasSemBarbearia: 0 });
    });

    it('consulta por id de outra barbearia não encontra (RLS + filtro explícito)', async () => {
      const deB = await pedidoCriar(BARBEARIA_B, { nome: 'Alheia' });
      await expect(consultar.executar(BARBEARIA_A, deB.id)).rejects.toBeInstanceOf(
        ClienteNaoEncontradoError,
      );
      const r = await comoAplicacao(BARBEARIA_A, 'select id from cliente where id = $1', [deB.id]);
      expect(r.rowCount).toBe(0);
    });
  });

  describe('grants (papel corteo_app)', () => {
    it('não apaga cliente (sem DELETE)', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Sem Apagar' });
      const erro = await capturarErro(
        comoAplicacao(BARBEARIA_A, 'delete from cliente where id = $1', [c.id]),
      );
      expect(codigoDoErro(erro)).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it('não troca conta_id nem tenant_id (colunas sem UPDATE)', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Coluna Protegida' });
      const outraConta = await criarConta('Outra Ficticia');
      const erroConta = await capturarErro(
        comoAplicacao(BARBEARIA_A, 'update cliente set conta_id = $2 where id = $1', [
          c.id,
          outraConta,
        ]),
      );
      expect(codigoDoErro(erroConta)).toBe(PRIVILEGIO_INSUFICIENTE);
      const erroTenant = await capturarErro(
        comoAplicacao(BARBEARIA_A, 'update cliente set tenant_id = $2 where id = $1', [
          c.id,
          BARBEARIA_B,
        ]),
      );
      expect(codigoDoErro(erroTenant)).toBe(PRIVILEGIO_INSUFICIENTE);
    });

    it('UPDATE de nome e de ativo é permitido', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Pode Editar' });
      const r = await comoAplicacao(
        BARBEARIA_A,
        'update cliente set nome = $2, ativo = false where id = $1',
        [c.id, 'Editado'],
      );
      expect(r.rowCount).toBe(1);
    });
  });

  describe('FK composta, CHECKs e unicidade de conta', () => {
    it('FK (tenant_id, conta_id): conta com vínculo só em A não liga cliente de B', async () => {
      const contaSoA = await criarConta('So Em A');
      await vincular(BARBEARIA_A, contaSoA, 'cliente');
      const erro = await capturarErro(
        comoAplicacao(
          BARBEARIA_B,
          `insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
           values ($1, $2, 'Cruzada', true, now(), now())`,
          [BARBEARIA_B, contaSoA],
        ),
      );
      expect(codigoDoErro(erro)).toBe(FK_VIOLADA);
    });

    it('FK: conta sem nenhum vínculo é recusada', async () => {
      const semVinculo = await criarConta('Sem Vinculo');
      const erro = await capturarErro(
        comoAplicacao(
          BARBEARIA_A,
          `insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
           values ($1, $2, 'Sem Vinculo', true, now(), now())`,
          [BARBEARIA_A, semVinculo],
        ),
      );
      expect(codigoDoErro(erro)).toBe(FK_VIOLADA);
    });

    const casosCheck: [
      string,
      { nome?: string; cpf?: string; telefone?: string; email?: string },
    ][] = [
      ['nome vazio', { nome: '' }],
      ['nome com espaço nas pontas', { nome: ' Ana ' }],
      ['cpf com 10 dígitos', { cpf: '1234567890' }],
      ['telefone sem +', { telefone: '11999990000' }],
      ['e-mail com maiúsculas', { email: 'Ana@Exemplo.invalid' }],
    ];
    it.each(casosCheck)('CHECK recusa %s', async (_descricao, campos) => {
      const erro = await capturarErro(
        comoAplicacao(
          BARBEARIA_A,
          `insert into cliente (tenant_id, nome, cpf, telefone, email, ativo, criado_em, atualizado_em)
           values ($1, $2, $3, $4, $5, true, now(), now())`,
          [
            BARBEARIA_A,
            campos.nome ?? 'Pessoa Ficticia',
            campos.cpf ?? null,
            campos.telefone ?? null,
            campos.email ?? null,
          ],
        ),
      );
      expect(codigoDoErro(erro)).toBe(CHECK_VIOLADA);
    });

    it('CHECK recusa nascimento antes de 1900-01-01', async () => {
      const erro = await capturarErro(
        comoAplicacao(
          BARBEARIA_A,
          `insert into cliente (tenant_id, nome, data_nascimento, ativo, criado_em, atualizado_em)
           values ($1, 'Pessoa Ficticia', '1899-12-31', true, now(), now())`,
          [BARBEARIA_A],
        ),
      );
      expect(codigoDoErro(erro)).toBe(CHECK_VIOLADA);
    });

    it('uma conta tem no máximo um cadastro por barbearia; a mesma conta pode ter um em cada barbearia', async () => {
      const conta = await criarConta('Dupla Ficticia');
      await vincular(BARBEARIA_A, conta, 'cliente');
      await vincular(BARBEARIA_B, conta, 'cliente');
      const insert = (barbearia: string) =>
        comoAplicacao(
          barbearia,
          `insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
           values ($1, $2, 'Dupla Ficticia', true, now(), now())`,
          [barbearia, conta],
        );
      await insert(BARBEARIA_A);
      expect(codigoDoErro(await capturarErro(insert(BARBEARIA_A)))).toBe(UNICA_VIOLADA);
      await expect(insert(BARBEARIA_B)).resolves.toBeDefined();
    });
  });

  describe('CPF: repetição, inativos, limpeza, outra barbearia e simultaneidade', () => {
    it('CPF repetido na barbearia é recusado sem vazar o CPF nem o nome do outro', async () => {
      const cpf = gerarCpf();
      await pedidoCriar(BARBEARIA_A, { nome: 'Primeira Ficticia', cpf: pontuarCpf(cpf) });
      const erro = await capturarErro(pedidoCriar(BARBEARIA_A, { nome: 'Segunda Ficticia', cpf }));
      expect(erro).toBeInstanceOf(CpfRepetidoError);
      expect(String((erro as Error).message)).not.toContain(cpf);
      expect(String((erro as Error).message)).not.toContain('Primeira');
    });

    it('CPF de cliente INATIVO continua reservado', async () => {
      const cpf = gerarCpf();
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Desativada', cpf });
      await alterar.executar({
        barbeariaId: BARBEARIA_A,
        atorContaId: CONTA_ADMIN,
        id: c.id,
        entrada: entrada({ ativo: false }),
      });
      await expect(pedidoCriar(BARBEARIA_A, { nome: 'Nova', cpf })).rejects.toBeInstanceOf(
        CpfRepetidoError,
      );
    });

    it('limpar o CPF libera o número para outro cadastro', async () => {
      const cpf = gerarCpf();
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Vai Limpar', cpf });
      await alterar.executar({
        barbeariaId: BARBEARIA_A,
        atorContaId: CONTA_ADMIN,
        id: c.id,
        entrada: entrada({ cpf: null }),
      });
      await expect(pedidoCriar(BARBEARIA_A, { nome: 'Recebe', cpf })).resolves.toBeDefined();
    });

    it('o mesmo CPF é aceito em outra barbearia', async () => {
      const cpf = gerarCpf();
      await pedidoCriar(BARBEARIA_A, { nome: 'Em A', cpf });
      await expect(pedidoCriar(BARBEARIA_B, { nome: 'Em B', cpf })).resolves.toBeDefined();
    });

    it('dois POST simultâneos com o mesmo CPF: um cria e o outro é 409; uma auditoria', async () => {
      const cpf = gerarCpf();
      const resultados = await Promise.allSettled([
        pedidoCriar(BARBEARIA_A, { nome: 'Corrida Um', cpf }),
        pedidoCriar(BARBEARIA_A, { nome: 'Corrida Dois', cpf }),
      ]);
      const ok = resultados.filter((r) => r.status === 'fulfilled');
      const falhas = resultados.filter((r) => r.status === 'rejected');
      expect(ok).toHaveLength(1);
      expect(falhas).toHaveLength(1);
      expect((falhas[0] as PromiseRejectedResult).reason).toBeInstanceOf(CpfRepetidoError);
      const criadoId = (ok[0] as PromiseFulfilledResult<{ id: string }>).value.id;
      expect(
        await contar('select count(*)::text as n from cliente where tenant_id = $1 and cpf = $2', [
          BARBEARIA_A,
          cpf,
        ]),
      ).toBe(1);
      expect(
        await contar(
          "select count(*)::text as n from auditoria where alvo_id = $1 and acao = 'cliente.criado'",
          [criadoId],
        ),
      ).toBe(1);
    });

    it('dois PATCH simultâneos no mesmo cliente: ambos gravam, cada mudança é auditada', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Alvo Concorrente' });
      await Promise.all([
        alterar.executar({
          barbeariaId: BARBEARIA_A,
          atorContaId: CONTA_ADMIN,
          id: c.id,
          entrada: entrada({ nome: 'Nome Um' }),
        }),
        alterar.executar({
          barbeariaId: BARBEARIA_A,
          atorContaId: CONTA_ADMIN,
          id: c.id,
          entrada: entrada({ nome: 'Nome Dois' }),
        }),
      ]);
      const final = await consultar.executar(BARBEARIA_A, c.id);
      expect(['Nome Um', 'Nome Dois']).toContain(final.nome);
      expect(
        await contar(
          "select count(*)::text as n from auditoria where alvo_id = $1 and acao = 'cliente.alterado'",
          [c.id],
        ),
      ).toBe(2);
    });

    it('dois PATCH simultâneos que querem o mesmo CPF em clientes diferentes: um é 409', async () => {
      const cpf = gerarCpf();
      const x = await pedidoCriar(BARBEARIA_A, { nome: 'Pretendente X' });
      const y = await pedidoCriar(BARBEARIA_A, { nome: 'Pretendente Y' });
      const resultados = await Promise.allSettled([
        alterar.executar({
          barbeariaId: BARBEARIA_A,
          atorContaId: CONTA_ADMIN,
          id: x.id,
          entrada: entrada({ cpf }),
        }),
        alterar.executar({
          barbeariaId: BARBEARIA_A,
          atorContaId: CONTA_ADMIN,
          id: y.id,
          entrada: entrada({ cpf }),
        }),
      ]);
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(resultados.filter((r) => r.status === 'rejected')).toHaveLength(1);
    });
  });

  describe('data de nascimento e "hoje" no fuso da barbearia', () => {
    it('perto da meia-noite: 23/12 02:30 UTC é 22/12 23:30 em São Paulo (A), então 23/12 é futuro em A', async () => {
      relogio.definir(new Date('2026-12-23T02:30:00.000Z'));
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Futuro Local', dataNascimento: '2026-12-23' }),
      ).rejects.toBeInstanceOf(DadosClienteInvalidosError);
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Ontem Local', dataNascimento: '2026-12-22' }),
      ).resolves.toBeDefined();
    });

    it('a mesma hora em UTC (B) já é 23/12: a data passa; prova que o fuso é o da barbearia', async () => {
      relogio.definir(new Date('2026-12-23T02:30:00.000Z'));
      await expect(
        pedidoCriar(BARBEARIA_B, { nome: 'Hoje UTC', dataNascimento: '2026-12-23' }),
      ).resolves.toBeDefined();
    });

    it('depois da meia-noite local (03:30 UTC = 00:30 em SP), 23/12 passa em A', async () => {
      relogio.definir(new Date('2026-12-23T03:30:00.000Z'));
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Hoje Local', dataNascimento: '2026-12-23' }),
      ).resolves.toBeDefined();
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Dia Seguinte', dataNascimento: '2026-12-24' }),
      ).rejects.toBeInstanceOf(DadosClienteInvalidosError);
    });

    it('limites: 1900-01-01 passa; 1899-12-31 e 30/02 não', async () => {
      relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Limite', dataNascimento: '1900-01-01' }),
      ).resolves.toBeDefined();
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Antes', dataNascimento: '1899-12-31' }),
      ).rejects.toBeInstanceOf(DadosClienteInvalidosError);
      await expect(
        pedidoCriar(BARBEARIA_A, { nome: 'Nao Existe', dataNascimento: '2026-02-30' }),
      ).rejects.toBeInstanceOf(DadosClienteInvalidosError);
    });
  });

  describe('auditoria do PATCH e cadastro sem mudança', () => {
    it('PATCH sem mudança real não audita nem altera atualizadoEm', async () => {
      const c = await pedidoCriar(BARBEARIA_A, {
        nome: 'Sem Mudanca',
        telefone: '(11) 97777-1111',
      });
      const antes = await consultar.executar(BARBEARIA_A, c.id);
      const contagemAntes = await contar(
        'select count(*)::text as n from auditoria where alvo_id = $1',
        [c.id],
      );
      relogio.avancarMs(60_000);
      const depois = await alterar.executar({
        barbeariaId: BARBEARIA_A,
        atorContaId: CONTA_ADMIN,
        id: c.id,
        entrada: entrada({ nome: 'Sem Mudanca', telefone: '+5511977771111' }),
      });
      expect(depois.atualizadoEm.getTime()).toBe(antes.atualizadoEm.getTime());
      expect(
        await contar('select count(*)::text as n from auditoria where alvo_id = $1', [c.id]),
      ).toBe(Number(contagemAntes));
    });

    it('dados e estado mudando juntos geram dois registros; detalhes só com NOMES de campos', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Dois Registros' });
      await alterar.executar({
        barbeariaId: BARBEARIA_A,
        atorContaId: CONTA_ADMIN,
        id: c.id,
        entrada: entrada({ nome: 'Nome Trocado Sentinela', ativo: false }),
      });
      const linhas = await ambiente.poolAdmin.query<{ acao: string; detalhes: unknown }>(
        'select acao, detalhes from auditoria where alvo_id = $1 order by ocorrida_em, acao',
        [c.id],
      );
      const acoes = linhas.rows.map((l) => l.acao).sort();
      expect(acoes).toEqual(['cliente.alterado', 'cliente.criado', 'cliente.desativado']);
      const alterado = linhas.rows.find((l) => l.acao === 'cliente.alterado');
      expect(alterado?.detalhes).toEqual({ campos: ['nome'] });
      const texto = JSON.stringify(linhas.rows);
      expect(texto).not.toContain('Nome Trocado Sentinela');
      expect(texto).not.toContain('Dois Registros');
    });

    it('PATCH vazio é recusado (400 no HTTP; no caso de uso, DadosClienteInvalidosError)', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Vazio' });
      await expect(
        alterar.executar({
          barbeariaId: BARBEARIA_A,
          atorContaId: CONTA_ADMIN,
          id: c.id,
          entrada: entrada(),
        }),
      ).rejects.toBeInstanceOf(DadosClienteInvalidosError);
    });

    it('inativo continua legível pelo detalhe', async () => {
      const c = await pedidoCriar(BARBEARIA_A, { nome: 'Legivel Inativo' });
      await alterar.executar({
        barbeariaId: BARBEARIA_A,
        atorContaId: CONTA_ADMIN,
        id: c.id,
        entrada: entrada({ ativo: false }),
      });
      const detalhe = await consultar.executar(BARBEARIA_A, c.id);
      expect(detalhe.nome).toBe('Legivel Inativo');
      expect(detalhe.ativo).toBe(false);
    });
  });

  describe('listagem: busca, estado, ordenação e paginação', () => {
    it('50 clientes: paginação cobre todos, sem repetir nem pular', async () => {
      const barbearia = BARBEARIA_B;
      for (let i = 1; i <= 50; i++) {
        await pedidoCriar(barbearia, { nome: `Lote ${String(i).padStart(2, '0')}` });
      }
      const nomes: string[] = [];
      for (const pagina of [1, 2, 3]) {
        const r = await listar.executar(barbearia, {
          pagina,
          tamanho: 20,
          estado: 'todos',
          ordenacao: { campo: 'nome', direcao: 'asc' },
        });
        expect(r.total).toBeGreaterThanOrEqual(50);
        nomes.push(...r.itens.map((i) => i.nome));
      }
      const lote = nomes.filter((n) => n.startsWith('Lote '));
      expect(lote).toHaveLength(50);
      expect(new Set(lote).size).toBe(50);
    });

    it('ordenação: por nome (pt-BR, acento junto da letra base) e por atualizadoEm decrescente', async () => {
      const barbearia = BARBEARIA_A;
      relogio.definir(new Date('2026-12-22T15:00:00.000Z'));
      const zeca = await pedidoCriar(barbearia, { nome: 'Zeca Ordem' });
      await pedidoCriar(barbearia, { nome: 'Ádria Ordem' });
      await pedidoCriar(barbearia, { nome: 'Bruno Ordem' });
      const porNome = await listar.executar(barbearia, {
        pagina: 1,
        tamanho: 100,
        busca: 'Ordem',
        estado: 'todos',
        ordenacao: { campo: 'nome', direcao: 'asc' },
      });
      expect(porNome.itens.map((i) => i.nome)).toEqual([
        'Ádria Ordem',
        'Bruno Ordem',
        'Zeca Ordem',
      ]);

      relogio.definir(new Date('2026-12-22T16:00:00.000Z'));
      await alterar.executar({
        barbeariaId: barbearia,
        atorContaId: CONTA_ADMIN,
        id: zeca.id,
        entrada: entrada({ nome: 'Zeca Ordem Editado' }),
      });
      const porAtualizacao = await listar.executar(barbearia, {
        pagina: 1,
        tamanho: 100,
        busca: 'Ordem',
        estado: 'todos',
        ordenacao: { campo: 'atualizadoEm', direcao: 'desc' },
      });
      expect(porAtualizacao.itens[0]?.nome).toBe('Zeca Ordem Editado');
    });

    it('busca por parte do nome, com % e _ literais, e CPF não encontra', async () => {
      const barbearia = BARBEARIA_A;
      const cpf = gerarCpf();
      await pedidoCriar(barbearia, { nome: 'Busca Marcadora Ficticia', cpf: pontuarCpf(cpf) });
      const porNome = await listar.executar(barbearia, {
        pagina: 1,
        tamanho: 50,
        busca: 'marcadora',
        estado: 'todos',
      });
      expect(porNome.itens.map((i) => i.nome)).toContain('Busca Marcadora Ficticia');
      expect(
        (await listar.executar(barbearia, { pagina: 1, tamanho: 50, busca: '%', estado: 'todos' }))
          .total,
      ).toBe(0);
      expect(
        (await listar.executar(barbearia, { pagina: 1, tamanho: 50, busca: '_', estado: 'todos' }))
          .total,
      ).toBe(0);
      expect(
        (await listar.executar(barbearia, { pagina: 1, tamanho: 50, busca: cpf, estado: 'todos' }))
          .total,
      ).toBe(0);
      expect(
        (
          await listar.executar(barbearia, {
            pagina: 1,
            tamanho: 50,
            busca: pontuarCpf(cpf),
            estado: 'todos',
          })
        ).total,
      ).toBe(0);
    });

    it('telefone com máscara encontra; trecho do telefone também', async () => {
      const barbearia = BARBEARIA_A;
      await pedidoCriar(barbearia, { nome: 'Fone Ficticio', telefone: '(11) 98888-7777' });
      for (const busca of ['(11) 98888-7777', '98888', '+55 11 98888']) {
        const r = await listar.executar(barbearia, {
          pagina: 1,
          tamanho: 50,
          busca,
          estado: 'todos',
        });
        expect(
          r.itens.map((i) => i.nome),
          busca,
        ).toContain('Fone Ficticio');
      }
    });

    it('busca sem acento não acha nome com acento (ADR 0028: acento importa); caixa não importa', async () => {
      const barbearia = BARBEARIA_A;
      await pedidoCriar(barbearia, { nome: 'Ângela Ficticia' });
      expect(
        (
          await listar.executar(barbearia, {
            pagina: 1,
            tamanho: 50,
            busca: 'angela',
            estado: 'todos',
          })
        ).total,
      ).toBe(0);
      expect(
        (
          await listar.executar(barbearia, {
            pagina: 1,
            tamanho: 50,
            busca: 'ÂNGELA',
            estado: 'todos',
          })
        ).total,
      ).toBeGreaterThan(0);
    });

    it('estado: padrão mostra ativos; inativos e todos', async () => {
      const barbearia = BARBEARIA_A;
      const c = await pedidoCriar(barbearia, { nome: 'Filtro Estado Ficticio' });
      await alterar.executar({
        barbeariaId: barbearia,
        atorContaId: CONTA_ADMIN,
        id: c.id,
        entrada: entrada({ ativo: false }),
      });
      const padrao = await listar.executar(barbearia, {
        pagina: 1,
        tamanho: 50,
        busca: 'filtro estado',
        estado: 'ativos',
      });
      expect(padrao.total).toBe(0);
      const inativos = await listar.executar(barbearia, {
        pagina: 1,
        tamanho: 50,
        busca: 'filtro estado',
        estado: 'inativos',
      });
      expect(inativos.total).toBe(1);
    });
  });

  describe('consumidor do evento de vínculo (GarantirClienteDaConta)', () => {
    it('evento repetido e simultâneo: um cliente e uma auditoria; nome copiado normalizado', async () => {
      const conta = await criarConta('  Ana\u0301   Clara  ');
      await vincular(BARBEARIA_A, conta, 'cliente');
      await Promise.all([
        garantir.executar({ barbeariaId: BARBEARIA_A, contaId: conta, atorContaId: conta }),
        garantir.executar({ barbeariaId: BARBEARIA_A, contaId: conta, atorContaId: conta }),
      ]);
      await garantir.executar({ barbeariaId: BARBEARIA_A, contaId: conta, atorContaId: conta });
      expect(
        await contar(
          'select count(*)::text as n from cliente where tenant_id = $1 and conta_id = $2',
          [BARBEARIA_A, conta],
        ),
      ).toBe(1);
      const linha = await ambiente.poolAdmin.query<{ nome: string; id: string }>(
        'select nome, id from cliente where tenant_id = $1 and conta_id = $2',
        [BARBEARIA_A, conta],
      );
      expect(linha.rows[0]?.nome).toBe('Aná Clara'.normalize('NFC'));
      expect(
        await contar(
          "select count(*)::text as n from auditoria where alvo_id = $1 and acao = 'cliente.criado' and ator_tipo = 'conta' and ator_conta_id = $2",
          [linha.rows[0]!.id, conta],
        ),
      ).toBe(1);
    });

    it('conta sem vínculo na barbearia não gera cliente', async () => {
      const conta = await criarConta('Sem Vinculo Aqui');
      await garantir.executar({ barbeariaId: BARBEARIA_A, contaId: conta, atorContaId: conta });
      expect(
        await contar(
          'select count(*)::text as n from cliente where tenant_id = $1 and conta_id = $2',
          [BARBEARIA_A, conta],
        ),
      ).toBe(0);
    });

    it('e-mail igual NÃO liga a cadastro manual: cria outro, e o manual continua sem conta', async () => {
      const email = `igual.${randomUUID()}@exemplo.invalid`;
      await ambiente.poolAdmin.query(
        `insert into cliente (tenant_id, nome, email, ativo, criado_em, atualizado_em)
         values ($1, 'Cadastro Manual', $2, true, now(), now())`,
        [BARBEARIA_A, email],
      );
      const conta = await ambiente.poolAdmin.query<{ id: string }>(
        'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
        ['Conta Mesmo Email', email, '$argon2id$ficticio'],
      );
      const contaId = conta.rows[0]!.id;
      await vincular(BARBEARIA_A, contaId, 'cliente');
      await garantir.executar({ barbeariaId: BARBEARIA_A, contaId, atorContaId: contaId });
      expect(
        await contar(
          'select count(*)::text as n from cliente where tenant_id = $1 and conta_id = $2',
          [BARBEARIA_A, contaId],
        ),
      ).toBe(1);
      expect(
        await contar(
          'select count(*)::text as n from cliente where tenant_id = $1 and email = $2 and conta_id is null',
          [BARBEARIA_A, email],
        ),
      ).toBe(1);
    });

    it('cadastro desativado não é reativado nem duplicado por evento repetido', async () => {
      const conta = await criarConta('Reativa Nao');
      await vincular(BARBEARIA_A, conta, 'cliente');
      await garantir.executar({ barbeariaId: BARBEARIA_A, contaId: conta, atorContaId: conta });
      await ambiente.poolAdmin.query(
        'update cliente set ativo = false where tenant_id = $1 and conta_id = $2',
        [BARBEARIA_A, conta],
      );
      await garantir.executar({ barbeariaId: BARBEARIA_A, contaId: conta, atorContaId: conta });
      const linhas = await ambiente.poolAdmin.query<{ ativo: boolean }>(
        'select ativo from cliente where tenant_id = $1 and conta_id = $2',
        [BARBEARIA_A, conta],
      );
      expect(linhas.rows).toEqual([{ ativo: false }]);
    });

    it('falha do consumidor não desfaz o vínculo; o log tem só o nome do evento e o tipo do erro', async () => {
      // Nome que passa na CHECK do banco (btrim só tira espaços) mas vira vazio no domínio: o consumidor
      // falha ("nome_de_conta_invalido"), e o vínculo, já gravado, precisa continuar.
      const conta = await ambiente.poolAdmin.query<{ id: string }>(
        'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
        ['\t', `falha.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
      );
      const contaId = conta.rows[0]!.id;
      await vincular(BARBEARIA_A, contaId, 'cliente');
      const logger = new LoggerCapturado();
      const publicador = new PublicadorEventosEmProcesso(logger);
      publicador.assinar<{
        nome: 'VinculoDeClienteCriado';
        tenantId: string;
        contaId: string;
        atorContaId: string;
        vinculoId: string;
      }>('VinculoDeClienteCriado', (evento) =>
        garantir.executar({
          barbeariaId: evento.tenantId,
          contaId: evento.contaId,
          atorContaId: evento.atorContaId,
        }),
      );
      await expect(
        publicador.publicar({
          nome: 'VinculoDeClienteCriado',
          tenantId: BARBEARIA_A,
          contaId,
          atorContaId: contaId,
          vinculoId: randomUUID(),
        }),
      ).resolves.toBeUndefined();
      expect(
        await contar(
          'select count(*)::text as n from vinculo where tenant_id = $1 and conta_id = $2',
          [BARBEARIA_A, contaId],
        ),
      ).toBe(1);
      expect(logger.erros).toHaveLength(1);
      expect(logger.erros[0]?.mensagem).toBe('falha_consumidor_evento');
      expect(JSON.stringify(logger.erros)).not.toMatch(/Ficticio|exemplo\.invalid/);
    });
  });
});
