import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { servicosDaBarbeariaComExecutor } from '../../../../test/contrato-servicos.js';
import {
  contratosDeIdentidade,
  type ContratosDeIdentidade,
} from '../../../../test/contrato-identidade.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { LimiteExcedidoError } from '../../../shared/limite-requisicoes.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { AssociarConta } from '../application/associar-conta.js';
import { CriarProfissional } from '../application/criar-profissional.js';
import {
  AtorSemPermissaoError,
  ConflitoDeContaError,
  ContaJaAssociadaError,
  EmailDeContaError,
  ProfissionalNaoEncontradoError,
} from '../application/erros.js';
import { RemoverConta } from '../application/remover-conta.js';
import { VisaoDeProfissionais } from '../application/visao.js';
import { ContaDoProfissionalPostgres } from './conta-do-profissional-postgres.js';
import { RepositorioProfissionalPostgres } from './repositorio-profissional-postgres.js';
import type { EntradaProfissional } from '../domain/profissional.js';

/** `EntradaProfissional` exige as três chaves; o que não é enviado vai `undefined`. */
function entradaDe(
  parcial: Partial<Record<'nomeExibicao' | 'ativo' | 'servicoIds', unknown>>,
): EntradaProfissional {
  return { nomeExibicao: undefined, ativo: undefined, servicoIds: undefined, ...parcial };
}

// Dados FICTÍCIOS. Fatias 4 e 5 da spec 0007 em PostgreSQL real: associar e remover a conta do profissional,
// com os contratos reais de identidade-acesso. O monitor (superusuário do contêiner, só para observar)
// confirma em pg_stat_activity que a operação concorrente está ESPERANDO a trava.
const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const PRAZO_MS = 10_000;
const CARIMBO = new Date('2026-12-23T12:00:00.000Z');

function codigoAleatorio(): string {
  let codigo = '';
  for (let i = 0; i < 8; i++) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return codigo;
}

async function esperarAte(fn: () => Promise<boolean>, mensagem: string): Promise<void> {
  const fim = Date.now() + PRAZO_MS;
  while (Date.now() < fim) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`prazo estourado: ${mensagem}`);
}

/** Acompanha a promessa sem bloquear: `settled` diz se já resolveu ou falhou. */
function acompanhar<T>(promessa: Promise<T>) {
  let settled = false;
  const final = promessa.then(
    (valor) => {
      settled = true;
      return { ok: true as const, valor };
    },
    (erro: unknown) => {
      settled = true;
      return { ok: false as const, erro };
    },
  );
  return { settled: () => settled, final };
}

describe('profissionais: associar e remover conta (PostgreSQL real, spec 0007 fatias 4 e 5)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let monitor: pg.Pool;
  let executor: ExecutorTransacionalPostgres;
  let profissionais: RepositorioProfissionalPostgres;
  let contas: ContaDoProfissionalPostgres;
  let contratos: ContratosDeIdentidade;
  let servicos: ServicosDaBarbearia;
  let criar: CriarProfissional;
  let associar: AssociarConta;
  let remover: RemoverConta;
  let visao: VisaoDeProfissionais;
  const relogio = new RelogioFixo(CARIMBO);

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 8 });
    monitor = new pg.Pool({ connectionString: ambiente.urlSuper, max: 1 });
    executor = new ExecutorTransacionalPostgres(pool);
    profissionais = new RepositorioProfissionalPostgres();
    contas = new ContaDoProfissionalPostgres();
    contratos = contratosDeIdentidade(executor, relogio);
    servicos = await servicosDaBarbeariaComExecutor(executor);
    visao = new VisaoDeProfissionais(profissionais, servicos);
    criar = new CriarProfissional(executor, profissionais, servicos, visao, relogio);
    associar = new AssociarConta(
      executor,
      profissionais,
      contas,
      contratos.localizarConta,
      contratos.garantirVinculo,
      visao,
      relogio,
    );
    remover = new RemoverConta(
      executor,
      profissionais,
      contas,
      contratos.desativarVinculo,
      relogio,
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await monitor?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  async function novaBarbearia(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Conta Ficticia', $1, 'UTC', true) returning id`,
      [codigoAleatorio()],
    );
    return r.rows[0]!.id;
  }

  /** Conta fictícia com e-mail único (o e-mail volta para a busca). */
  async function novaConta(): Promise<{ id: string; email: string }> {
    const email = `pessoa.${randomUUID()}@exemplo.invalid`;
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Pessoa Ficticia', email, '$argon2id$ficticio'],
    );
    return { id: r.rows[0]!.id, email };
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

  /** Administrador ativo: o ator da operação. */
  async function novoAdministrador(barbearia: string): Promise<string> {
    const conta = await novaConta();
    await vincular(barbearia, conta.id, 'administrador');
    return conta.id;
  }

  async function novoProfissional(barbearia: string, nome: string, servicoIds: string[] = []) {
    return criar.executar(barbearia, entradaDe({ nomeExibicao: nome, servicoIds }));
  }

  const associarPedido = (
    barbearia: string,
    ator: string,
    id: string,
    email: string | undefined,
  ) => ({
    barbeariaId: barbearia,
    atorContaId: ator,
    id,
    email,
  });

  /** Estado gravado, lido pelo papel administrativo (conferência, não exercita o código). */
  async function profissionalDireto(id: string) {
    const r = await ambiente.poolAdmin.query<{ conta_id: string | null; ativo: boolean }>(
      'select conta_id, ativo from profissional where id = $1',
      [id],
    );
    return r.rows[0]!;
  }

  async function vinculoDireto(barbearia: string, conta: string) {
    const r = await ambiente.poolAdmin.query<{
      id: string;
      papel: string;
      ativo: boolean;
      atualizado_em: Date;
    }>(
      'select id, papel, ativo, atualizado_em from vinculo where tenant_id = $1 and conta_id = $2',
      [barbearia, conta],
    );
    return r.rows;
  }

  async function auditoriaDo(alvoId: string): Promise<string[]> {
    const r = await ambiente.poolAdmin.query<{ acao: string }>(
      'select acao from auditoria where alvo_id = $1 order by ocorrida_em, acao',
      [alvoId],
    );
    return r.rows.map((linha) => linha.acao);
  }

  async function auditoriasDaBarbearia(barbearia: string): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ registro: string }>(
      'select row_to_json(a)::text as registro from auditoria a where tenant_id = $1',
      [barbearia],
    );
    return r.rows.map((linha) => linha.registro).join('\n');
  }

  describe('associar: cada situação do vínculo da conta', () => {
    it('sem vínculo: cria barbeiro ativo, associa e audita os dois lados', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Sem Vinculo');

      const visto = await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));

      expect(visto.contaAssociada).toBe(true);
      expect(await vinculoDireto(barbearia, alvo.id)).toEqual([
        expect.objectContaining({ papel: 'barbeiro', ativo: true }),
      ]);
      const [vinculo] = await vinculoDireto(barbearia, alvo.id);
      expect(await auditoriaDo(vinculo!.id)).toEqual(['vinculo.criado']);
      expect(await auditoriaDo(p.id)).toEqual(['profissional.conta_associada']);
      expect((await profissionalDireto(p.id)).conta_id).toBe(alvo.id);
    });

    it('barbeiro ativo: associa sem criar outro vínculo', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const vinculoId = await vincular(barbearia, alvo.id, 'barbeiro');
      const p = await novoProfissional(barbearia, 'Barbeiro Ativo');

      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));

      expect((await profissionalDireto(p.id)).conta_id).toBe(alvo.id);
      expect(await auditoriaDo(vinculoId)).toEqual([]);
    });

    it('barbeiro inativo: reativa, audita a reativação e associa', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const vinculoId = await vincular(barbearia, alvo.id, 'barbeiro', false);
      const p = await novoProfissional(barbearia, 'Barbeiro Inativo');

      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));

      expect((await vinculoDireto(barbearia, alvo.id))[0]).toMatchObject({ ativo: true });
      expect(await auditoriaDo(vinculoId)).toEqual(['vinculo.ativado']);
      expect((await profissionalDireto(p.id)).conta_id).toBe(alvo.id);
    });

    it.each([
      ['cliente', 'cliente', true],
      ['administrador', 'administrador', true],
      ['cliente inativo', 'cliente', false],
    ] as const)(
      'conta de outro papel (%s): 409 papel_incompativel, profissional e vínculo intactos',
      async (_nome, papel, ativo) => {
        const barbearia = await novaBarbearia();
        const ator = await novoAdministrador(barbearia);
        const alvo = await novaConta();
        const vinculoId = await vincular(barbearia, alvo.id, papel, ativo);
        const antes = await vinculoDireto(barbearia, alvo.id);
        const p = await novoProfissional(barbearia, 'Papel Errado');

        const erro = await associar
          .executar(associarPedido(barbearia, ator, p.id, alvo.email))
          .catch((e: unknown) => e);

        expect(erro).toBeInstanceOf(ConflitoDeContaError);
        expect((erro as ConflitoDeContaError).motivo).toBe('papel_incompativel');
        expect((await profissionalDireto(p.id)).conta_id).toBeNull();
        expect(await vinculoDireto(barbearia, alvo.id)).toEqual(antes);
        expect(await auditoriaDo(vinculoId)).toEqual([]);
      },
    );

    it('mesma conta já associada: devolve o estado atual, sem reativar o vínculo e sem auditar de novo', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const vinculoId = await vincular(barbearia, alvo.id, 'barbeiro');
      const p = await novoProfissional(barbearia, 'Mesma Conta');
      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));
      // Desativa o vínculo à mão: a mesma conta não pode reativá-lo ao ser associada de novo.
      await ambiente.poolAdmin.query('update vinculo set ativo = false where id = $1', [vinculoId]);
      const auditoriasAntes = await auditoriaDo(p.id);

      const visto = await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));

      expect(visto.contaAssociada).toBe(true);
      expect((await vinculoDireto(barbearia, alvo.id))[0]).toMatchObject({ ativo: false });
      expect(await auditoriaDo(vinculoId)).toEqual([]);
      expect(await auditoriaDo(p.id)).toEqual(auditoriasAntes);
    });

    it('e-mail sem conta: 400 com a mensagem orientadora, e nada muda', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const p = await novoProfissional(barbearia, 'Sem Conta');

      const erro = await associar
        .executar(associarPedido(barbearia, ator, p.id, `ninguem.${randomUUID()}@exemplo.invalid`))
        .catch((e: unknown) => e);

      expect(erro).toBeInstanceOf(EmailDeContaError);
      expect((erro as EmailDeContaError).motivo).toBe('nao_encontrada');
      expect((await profissionalDireto(p.id)).conta_id).toBeNull();
    });

    it('e-mail malformado ou ausente: 400 email_invalido', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const p = await novoProfissional(barbearia, 'Email Ruim');
      for (const email of ['sem-arroba', '', undefined]) {
        const erro = await associar
          .executar(associarPedido(barbearia, ator, p.id, email))
          .catch((e: unknown) => e);
        expect(erro).toBeInstanceOf(EmailDeContaError);
        expect((erro as EmailDeContaError).motivo).toBe('email_invalido');
      }
    });

    it('profissional inexistente ou de outra barbearia: 404', async () => {
      const barbearia = await novaBarbearia();
      const outra = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const daOutra = await novoProfissional(outra, 'Da Outra');

      for (const id of [randomUUID(), daOutra.id]) {
        const erro = await associar
          .executar(associarPedido(barbearia, ator, id, alvo.email))
          .catch((e: unknown) => e);
        expect(erro).toBeInstanceOf(ProfissionalNaoEncontradoError);
      }
      expect(await vinculoDireto(barbearia, alvo.id)).toEqual([]);
    });
  });

  describe('associar: conflitos e falhas desfazem tudo', () => {
    it('profissional que já tem outra conta: 409 e o vínculo da nova conta não é criado', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const primeira = await novaConta();
      const segunda = await novaConta();
      const p = await novoProfissional(barbearia, 'Ja Tem Conta');
      await associar.executar(associarPedido(barbearia, ator, p.id, primeira.email));

      const erro = await associar
        .executar(associarPedido(barbearia, ator, p.id, segunda.email))
        .catch((e: unknown) => e);

      expect(erro).toBeInstanceOf(ConflitoDeContaError);
      expect((erro as ConflitoDeContaError).motivo).toBe('profissional_com_outra_conta');
      expect(await vinculoDireto(barbearia, segunda.id)).toEqual([]);
      expect((await profissionalDireto(p.id)).conta_id).toBe(primeira.id);
    });

    it('conta já associada a outro profissional da barbearia: 409 conta_em_outro, sem órfãos', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p1 = await novoProfissional(barbearia, 'Primeiro');
      const p2 = await novoProfissional(barbearia, 'Segundo');
      await associar.executar(associarPedido(barbearia, ator, p1.id, alvo.email));
      const vinculoAntes = await vinculoDireto(barbearia, alvo.id);

      const erro = await associar
        .executar(associarPedido(barbearia, ator, p2.id, alvo.email))
        .catch((e: unknown) => e);

      expect(erro).toBeInstanceOf(ContaJaAssociadaError);
      expect((await profissionalDireto(p2.id)).conta_id).toBeNull();
      expect((await profissionalDireto(p1.id)).conta_id).toBe(alvo.id);
      expect(await vinculoDireto(barbearia, alvo.id)).toEqual(vinculoAntes);
    });

    it('ator rebaixado antes da escrita: 403 (ator_sem_permissao), nada é associado', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Ator Rebaixado');
      // O ator deixa de ser administrador depois de passar pela guarda (simulado no banco).
      await ambiente.poolAdmin.query(
        "update vinculo set papel = 'cliente' where tenant_id = $1 and conta_id = $2",
        [barbearia, ator],
      );

      const erro = await associar
        .executar(associarPedido(barbearia, ator, p.id, alvo.email))
        .catch((e: unknown) => e);

      expect(erro).toBeInstanceOf(AtorSemPermissaoError);
      expect((await profissionalDireto(p.id)).conta_id).toBeNull();
      expect(await vinculoDireto(barbearia, alvo.id)).toEqual([]);
    });

    it('falha depois de criar o vínculo desfaz o vínculo e a associação juntos', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Falha Depois');
      const falhando = new AssociarConta(
        executor,
        profissionais,
        {
          definir: async () => {
            throw new Error('falha_simulada_depois_do_vinculo');
          },
        },
        contratos.localizarConta,
        contratos.garantirVinculo,
        visao,
        relogio,
      );

      await expect(
        falhando.executar(associarPedido(barbearia, ator, p.id, alvo.email)),
      ).rejects.toThrow('falha_simulada_depois_do_vinculo');

      expect(await vinculoDireto(barbearia, alvo.id)).toEqual([]);
      expect((await profissionalDireto(p.id)).conta_id).toBeNull();
      expect(await auditoriasDaBarbearia(barbearia)).not.toContain('vinculo.criado');
    });
  });

  describe('corridas com trava observada', () => {
    it('mesma conta em dois profissionais, por dois administradores diferentes: um vence e não há órfãos', async () => {
      const barbearia = await novaBarbearia();
      const ator1 = await novoAdministrador(barbearia);
      const ator2 = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p1 = await novoProfissional(barbearia, 'Corrida Admin Um');
      const p2 = await novoProfissional(barbearia, 'Corrida Admin Dois');

      const [r1, r2] = await Promise.allSettled([
        associar.executar(associarPedido(barbearia, ator1, p1.id, alvo.email)),
        associar.executar(associarPedido(barbearia, ator2, p2.id, alvo.email)),
      ]);

      const cumpridas = [r1, r2].filter((r) => r.status === 'fulfilled');
      const recusadas = [r1, r2].filter((r) => r.status === 'rejected');
      expect(cumpridas).toHaveLength(1);
      expect(recusadas).toHaveLength(1);
      const motivo = (recusadas[0] as PromiseRejectedResult).reason;
      expect(
        motivo instanceof ContaJaAssociadaError ||
          (motivo instanceof ConflitoDeContaError && motivo.motivo === 'ja_vinculada'),
      ).toBe(true);
      const vinculos = await vinculoDireto(barbearia, alvo.id);
      expect(vinculos).toHaveLength(1);
      const ligados = await ambiente.poolAdmin.query<{ id: string }>(
        'select id from profissional where tenant_id = $1 and conta_id = $2',
        [barbearia, alvo.id],
      );
      expect(ligados.rows).toHaveLength(1);
      expect(await auditoriaDo(vinculos[0]!.id)).toEqual(['vinculo.criado']);
    });

    it('mesma conta em dois profissionais ao mesmo tempo: um vence e não há órfãos', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p1 = await novoProfissional(barbearia, 'Corrida Um');
      const p2 = await novoProfissional(barbearia, 'Corrida Dois');

      const [r1, r2] = await Promise.allSettled([
        associar.executar(associarPedido(barbearia, ator, p1.id, alvo.email)),
        associar.executar(associarPedido(barbearia, ator, p2.id, alvo.email)),
      ]);

      const cumpridas = [r1, r2].filter((r) => r.status === 'fulfilled');
      const recusadas = [r1, r2].filter((r) => r.status === 'rejected');
      expect(cumpridas).toHaveLength(1);
      expect(recusadas).toHaveLength(1);
      const motivo = (recusadas[0] as PromiseRejectedResult).reason;
      expect(
        motivo instanceof ContaJaAssociadaError ||
          (motivo instanceof ConflitoDeContaError && motivo.motivo === 'ja_vinculada'),
      ).toBe(true);
      const vinculos = await vinculoDireto(barbearia, alvo.id);
      expect(vinculos).toHaveLength(1);
      const ligados = await ambiente.poolAdmin.query<{ id: string }>(
        'select id from profissional where tenant_id = $1 and conta_id = $2',
        [barbearia, alvo.id],
      );
      expect(ligados.rows).toHaveLength(1);
      expect(await auditoriaDo(vinculos[0]!.id)).toEqual(['vinculo.criado']);
    });

    it('associar × mudança de papel em Acessos: espera a trava, sem deadlock, e a associação é recusada', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Associar Versus Acessos');
      const idAtor = (
        await ambiente.poolAdmin.query<{ id: string }>(
          'select id from vinculo where tenant_id = $1 and conta_id = $2',
          [barbearia, ator],
        )
      ).rows[0]!.id;

      // "Acessos": trava os administradores ativos em ordem de id e rebaixa o ator (como em AlteracaoAcesso).
      const acessos = await pool.connect();
      try {
        await acessos.query('begin');
        await acessos.query("select set_config('app.tenant_id', $1, true)", [barbearia]);
        await acessos.query(
          `select id from vinculo where tenant_id = $1 and (id = $2 or (papel = 'administrador' and ativo))
           order by id for no key update`,
          [barbearia, idAtor],
        );
        await acessos.query("update vinculo set papel = 'cliente' where id = $1", [idAtor]);

        const associacao = acompanhar(
          associar.executar(associarPedido(barbearia, ator, p.id, alvo.email)),
        );
        await esperarAte(async () => {
          const r = await monitor.query<{ n: number }>(
            `select count(*)::int as n from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'
                and query ilike '%for no key update%'`,
          );
          return (r.rows[0]?.n ?? 0) >= 1;
        }, 'associação não ficou esperando a trava de Acessos');
        expect(associacao.settled()).toBe(false);
        await acessos.query('commit');
        const resultado = await associacao.final;

        expect(resultado.ok).toBe(false);
        if (!resultado.ok) expect(resultado.erro).toBeInstanceOf(AtorSemPermissaoError);
        expect((await profissionalDireto(p.id)).conta_id).toBeNull();
        expect(await vinculoDireto(barbearia, alvo.id)).toEqual([]);
      } finally {
        await acessos.query('rollback').catch(() => undefined);
        acessos.release();
      }
    });
  });

  describe('limite de buscas por e-mail (do administrador, por conta)', () => {
    it('e-mail malformado não consome tentativa; 10 buscas passam e a 11ª é recusada com Retry-After', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const existente = await novaConta();

      for (let i = 0; i < 20; i++) {
        const r = await contratos.localizarConta.executar({
          email: 'nao-e-email',
          atorContaId: ator,
        });
        expect(r).toEqual({ tipo: 'email_invalido' });
      }
      // Busca bem-sucedida também conta, e a conta encontrada volta só como id.
      const achada = await contratos.localizarConta.executar({
        email: existente.email,
        atorContaId: ator,
      });
      expect(achada).toEqual({ tipo: 'encontrada', contaId: existente.id });
      for (let i = 0; i < 9; i++) {
        await contratos.localizarConta.executar({
          email: `ninguem.${randomUUID()}@exemplo.invalid`,
          atorContaId: ator,
        });
      }

      const erro = await contratos.localizarConta
        .executar({ email: existente.email, atorContaId: ator })
        .catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(LimiteExcedidoError);
      expect((erro as LimiteExcedidoError).retentarEmSegundos).toBeGreaterThan(0);
    });

    it('o limite é por administrador: outro administrador continua podendo buscar', async () => {
      const barbearia = await novaBarbearia();
      const primeiro = await novoAdministrador(barbearia);
      const segundo = await novoAdministrador(barbearia);
      for (let i = 0; i < 10; i++) {
        await contratos.localizarConta.executar({
          email: `ninguem.${randomUUID()}@exemplo.invalid`,
          atorContaId: primeiro,
        });
      }
      await expect(
        contratos.localizarConta.executar({
          email: `ninguem.${randomUUID()}@exemplo.invalid`,
          atorContaId: primeiro,
        }),
      ).rejects.toBeInstanceOf(LimiteExcedidoError);
      await expect(
        contratos.localizarConta.executar({
          email: `ninguem.${randomUUID()}@exemplo.invalid`,
          atorContaId: segundo,
        }),
      ).resolves.toEqual({ tipo: 'nao_encontrada' });
    });
  });

  describe('e-mail nunca vai para auditoria nem para erro', () => {
    it('auditoria da barbearia não contém o e-mail da conta, e a mensagem de erro também não', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Sem Email Em Log');
      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));
      await remover.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id });

      const registros = await auditoriasDaBarbearia(barbearia);
      expect(registros).not.toContain(alvo.email);
      expect(registros).not.toMatch(/@exemplo\.invalid/);

      const erro = await associar
        .executar(associarPedido(barbearia, ator, p.id, `outra.${randomUUID()}@exemplo.invalid`))
        .catch((e: unknown) => e);
      expect(JSON.stringify(erro)).not.toMatch(/@exemplo\.invalid/);
      expect((erro as Error).message).not.toMatch(/@/);
    });
  });

  describe('remover conta', () => {
    it('remove: zera a conta, desativa o vínculo de barbeiro e audita os dois lados', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Remover');
      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));
      const [vinculo] = await vinculoDireto(barbearia, alvo.id);

      await remover.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id });

      expect((await profissionalDireto(p.id)).conta_id).toBeNull();
      expect((await vinculoDireto(barbearia, alvo.id))[0]).toMatchObject({
        papel: 'barbeiro',
        ativo: false,
      });
      expect(await auditoriaDo(vinculo!.id)).toEqual(['vinculo.criado', 'vinculo.desativado']);
      expect(await auditoriaDo(p.id)).toEqual([
        'profissional.conta_associada',
        'profissional.conta_removida',
      ]);
    });

    it('idempotente: sem conta associada não faz nada e não audita', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const p = await novoProfissional(barbearia, 'Sem Conta Remover');

      await expect(
        remover.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id }),
      ).resolves.toBeUndefined();
      expect(await auditoriaDo(p.id)).toEqual([]);
    });

    it('segunda remoção seguida não audita de novo nem falha', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Duas Vezes');
      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));
      await remover.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id });

      await expect(
        remover.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id }),
      ).resolves.toBeUndefined();
      expect(await auditoriaDo(p.id)).toEqual([
        'profissional.conta_associada',
        'profissional.conta_removida',
      ]);
    });

    it('vínculo cujo papel foi trocado em Acessos não é tocado', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Papel Trocado');
      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));
      await ambiente.poolAdmin.query(
        "update vinculo set papel = 'cliente' where tenant_id = $1 and conta_id = $2",
        [barbearia, alvo.id],
      );
      const antes = await vinculoDireto(barbearia, alvo.id);

      await remover.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id });

      expect((await profissionalDireto(p.id)).conta_id).toBeNull();
      expect(await vinculoDireto(barbearia, alvo.id)).toEqual(antes);
      expect(antes[0]).toMatchObject({ papel: 'cliente', ativo: true });
    });

    it('falha depois de desativar o vínculo desfaz a desativação e a remoção juntas', async () => {
      const barbearia = await novaBarbearia();
      const ator = await novoAdministrador(barbearia);
      const alvo = await novaConta();
      const p = await novoProfissional(barbearia, 'Falha Ao Remover');
      await associar.executar(associarPedido(barbearia, ator, p.id, alvo.email));
      const antes = await vinculoDireto(barbearia, alvo.id);
      const falhando = new RemoverConta(
        executor,
        profissionais,
        {
          definir: async () => {
            throw new Error('falha_simulada_ao_remover');
          },
        },
        contratos.desativarVinculo,
        relogio,
      );

      await expect(
        falhando.executar({ barbeariaId: barbearia, atorContaId: ator, id: p.id }),
      ).rejects.toThrow('falha_simulada_ao_remover');

      expect(await vinculoDireto(barbearia, alvo.id)).toEqual(antes);
      expect((await profissionalDireto(p.id)).conta_id).toBe(alvo.id);
      expect(await auditoriaDo(p.id)).toEqual(['profissional.conta_associada']);
    });
  });
});
