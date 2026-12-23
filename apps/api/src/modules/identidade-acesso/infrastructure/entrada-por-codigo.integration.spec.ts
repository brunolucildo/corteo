import { randomUUID } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { PublicadorEventosEmProcesso } from '../../../infrastructure/publicador-eventos-em-processo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { LimiteRequisicoesPostgres } from '../../../infrastructure/limite-requisicoes-postgres.js';
import { ConsultarBarbeariaPorCodigo } from '../../../nucleo/barbearia/application/consultar-barbearia-por-codigo.js';
import { BarbeariaNaoEncontradaError } from '../../../nucleo/barbearia/application/erros.js';
import { BarbeariaModule } from '../../../nucleo/barbearia/barbearia.module.js';
import { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { VinculoDeClienteCriado } from '../../../shared/eventos.js';
import { LimiteExcedidoError } from '../../../shared/limite-requisicoes.js';
import { EntrarPorCodigo } from '../application/entrar-por-codigo.js';
import { VinculoJaExisteError } from '../application/erros.js';
import { CadastroVinculoClientePostgres } from './repositorio-vinculo-postgres.js';

// Dados FICTÍCIOS. Barbearia ativa ABCD2345; inativa PAUS2345. O limite é por CONTA: cada cenário usa
// contas novas, para que um teste não consuma o limite de outro.
const CODIGO_ATIVA = 'ABCD2345';
const CODIGO_INATIVA = 'PAUS2345';
const CODIGO_INEXISTENTE = 'ZZZZ2345';
const SEGREDO_LIMITE = 'segredo-limite-ficticio-de-teste-com-mais-de-32-bytes-ok';

async function capturarErro(promessa: Promise<unknown>): Promise<unknown> {
  try {
    await promessa;
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava falha, mas a operação foi concluída');
}

/** Fornece o executor (que em produção vem do `BancoModule`) ao `BarbeariaModule` real. */
@Global()
@Module({})
class ExecutorDeTesteModule {
  static comExecutor(executor: ExecutorTransacional) {
    return {
      module: ExecutorDeTesteModule,
      providers: [{ provide: ExecutorTransacional, useValue: executor }],
      exports: [ExecutorTransacional],
    };
  }
}

describe('entrada por código: vínculo de cliente (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let barbeariaAtivaId: string;
  let caso: EntrarPorCodigo;
  let publicador: PublicadorEventosEmProcesso;
  const relogio = new RelogioFixo();
  const eventosRecebidos: { vinculoId: string; visivelNoBanco: boolean }[] = [];
  let contadorContas = 0;

  async function novaConta(): Promise<string> {
    contadorContas += 1;
    const email = `entrada.${contadorContas}.${randomUUID()}@exemplo.invalid`;
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Pessoa Ficticia', email, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function contarVinculos(conta: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from vinculo where conta_id = $1',
      [conta],
    );
    return r.rows[0]!.n;
  }

  async function contarAuditoriaDoVinculo(conta: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      `select count(*)::int as n from auditoria a
         join vinculo v on v.id = a.alvo_id
        where v.conta_id = $1 and a.acao = 'vinculo.criado'`,
      [conta],
    );
    return r.rows[0]!.n;
  }

  beforeAll(async () => {
    relogio.definir(new Date('2026-12-23T12:00:00.000Z'));
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    pool.on('error', () => undefined);
    const executor = new ExecutorTransacionalPostgres(pool);

    const ativa = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Ativa Ficticia', $1, 'UTC', true) returning id`,
      [CODIGO_ATIVA],
    );
    barbeariaAtivaId = ativa.rows[0]!.id;
    await ambiente.poolAdmin.query(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Pausada Ficticia', $1, 'UTC', false)`,
      [CODIGO_INATIVA],
    );

    publicador = new PublicadorEventosEmProcesso();
    publicador.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', async (evento) => {
      // Visível para OUTRA conexão = já commitado (o evento sai só depois do commit).
      const r = await ambiente.poolAdmin.query<{ n: number }>(
        'select count(*)::int as n from vinculo where id = $1',
        [evento.vinculoId],
      );
      eventosRecebidos.push({ vinculoId: evento.vinculoId, visivelNoBanco: r.rows[0]!.n === 1 });
    });

    // A consulta vem do módulo do núcleo (a regra `nucleo-so-por-application` proíbe importar a infra).
    const modulo = await Test.createTestingModule({
      imports: [ExecutorDeTesteModule.comExecutor(executor), BarbeariaModule],
    }).compile();
    caso = new EntrarPorCodigo(
      modulo.get(ConsultarBarbeariaPorCodigo),
      new CadastroVinculoClientePostgres(executor),
      new LimiteRequisicoesPostgres(executor, SEGREDO_LIMITE),
      publicador,
      relogio,
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('código malformado, inexistente e de barbearia inativa dão o mesmo 404 (mesma mensagem, mesmo tipo)', async () => {
    const erros = [];
    for (const codigo of ['ABC', 'ABCD234O', CODIGO_INEXISTENTE, CODIGO_INATIVA]) {
      const conta = await novaConta();
      erros.push(await capturarErro(caso.executar(conta, codigo)));
      expect(await contarVinculos(conta)).toBe(0);
    }

    for (const erro of erros) {
      expect(erro).toBeInstanceOf(BarbeariaNaoEncontradaError);
    }
    expect(new Set(erros.map((e) => (e as Error).message)).size).toBe(1);
  });

  it('código válido (aceito em minúsculas) cria um vínculo de cliente e uma auditoria sem dado pessoal', async () => {
    const conta = await novaConta();
    const antes = eventosRecebidos.length;

    const resultado = await caso.executar(conta, CODIGO_ATIVA.toLowerCase());

    expect(resultado).toEqual({
      barbeariaId: barbeariaAtivaId,
      barbeariaNome: 'Barbearia Ativa Ficticia',
      papel: 'cliente',
    });
    const vinculos = await ambiente.poolAdmin.query<{ id: string; papel: string; ativo: boolean }>(
      'select id, papel, ativo from vinculo where conta_id = $1',
      [conta],
    );
    expect(vinculos.rows).toEqual([{ id: vinculos.rows[0]!.id, papel: 'cliente', ativo: true }]);
    const aud = await ambiente.poolAdmin.query<{
      ator_tipo: string;
      ator_conta_id: string;
      alvo_tipo: string;
      alvo_id: string;
      detalhes: Record<string, unknown>;
      tenant_id: string;
      texto: string;
    }>(
      `select ator_tipo, ator_conta_id, alvo_tipo, alvo_id, detalhes, tenant_id, a::text as texto
         from auditoria a where alvo_id = $1`,
      [vinculos.rows[0]!.id],
    );
    expect(aud.rows).toHaveLength(1);
    expect(aud.rows[0]).toMatchObject({
      ator_tipo: 'conta',
      ator_conta_id: conta,
      alvo_tipo: 'vinculo',
      tenant_id: barbeariaAtivaId,
      detalhes: { papelNovo: 'cliente' },
    });
    // Sem dado pessoal: nem o e-mail nem o nome aparecem no registro.
    expect(aud.rows[0]!.texto).not.toMatch(/exemplo\.invalid|Pessoa Ficticia/);
    expect(Object.keys(aud.rows[0]!.detalhes)).toEqual(['papelNovo']);
    // Evento publicado uma vez, já visível no banco.
    expect(eventosRecebidos.length).toBe(antes + 1);
    expect(eventosRecebidos.at(-1)).toEqual({
      vinculoId: vinculos.rows[0]!.id,
      visivelNoBanco: true,
    });
  });

  it('entradas simultâneas da mesma conta criam um só vínculo e uma só auditoria', async () => {
    const conta = await novaConta();

    const resultados = await Promise.allSettled([
      caso.executar(conta, CODIGO_ATIVA),
      caso.executar(conta, CODIGO_ATIVA),
      caso.executar(conta, CODIGO_ATIVA),
      caso.executar(conta, CODIGO_ATIVA),
    ]);

    const ok = resultados.filter((r) => r.status === 'fulfilled');
    const recusadas = resultados.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(recusadas).toHaveLength(3);
    for (const r of recusadas) {
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(VinculoJaExisteError);
    }
    expect(await contarVinculos(conta)).toBe(1);
    expect(await contarAuditoriaDoVinculo(conta)).toBe(1);
  });

  it('vínculo inativo não é reativado: 409 e o registro segue inativo, sem auditoria nova', async () => {
    const conta = await novaConta();
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, 'barbeiro', false, now(), now())`,
      [barbeariaAtivaId, conta],
    );
    const antesAud = await contarAuditoriaDoVinculo(conta);

    const erro = await capturarErro(caso.executar(conta, CODIGO_ATIVA));

    expect(erro).toBeInstanceOf(VinculoJaExisteError);
    const r = await ambiente.poolAdmin.query<{ papel: string; ativo: boolean }>(
      'select papel, ativo from vinculo where conta_id = $1',
      [conta],
    );
    expect(r.rows).toEqual([{ papel: 'barbeiro', ativo: false }]);
    expect(await contarAuditoriaDoVinculo(conta)).toBe(antesAud);
  });

  it('409 (já vinculada) consome tentativa e não zera o limite: a 6ª é 429 mesmo sendo 409 antes', async () => {
    const conta = await novaConta();
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, 'cliente', true, now(), now())`,
      [barbeariaAtivaId, conta],
    );

    for (let i = 0; i < 5; i++) {
      expect(await capturarErro(caso.executar(conta, CODIGO_ATIVA))).toBeInstanceOf(
        VinculoJaExisteError,
      );
    }
    expect(await capturarErro(caso.executar(conta, CODIGO_ATIVA))).toBeInstanceOf(
      LimiteExcedidoError,
    );
    // O limite é por conta: outra conta continua podendo entrar.
    const outra = await novaConta();
    await expect(caso.executar(outra, CODIGO_ATIVA)).resolves.toMatchObject({ papel: 'cliente' });
  });

  it('404 também consome tentativas; a 6ª tentativa da conta é 429 sem consultar a barbearia', async () => {
    const conta = await novaConta();
    for (let i = 0; i < 5; i++) {
      expect(await capturarErro(caso.executar(conta, CODIGO_INEXISTENTE))).toBeInstanceOf(
        BarbeariaNaoEncontradaError,
      );
    }

    const sexta = await capturarErro(caso.executar(conta, CODIGO_ATIVA));

    expect(sexta).toBeInstanceOf(LimiteExcedidoError);
    expect(await contarVinculos(conta)).toBe(0);
  });

  it('só o vínculo criado zera o contador: após a entrada, novas falhas começam do zero', async () => {
    const conta = await novaConta();
    for (let i = 0; i < 4; i++) {
      await capturarErro(caso.executar(conta, CODIGO_INEXISTENTE));
    }
    // 5ª tentativa cria o vínculo e zera o contador.
    await expect(caso.executar(conta, CODIGO_ATIVA)).resolves.toMatchObject({ papel: 'cliente' });

    // Agora a conta já tem vínculo, então cada tentativa dá 409 (não 429) até o novo limite.
    for (let i = 0; i < 5; i++) {
      expect(await capturarErro(caso.executar(conta, CODIGO_ATIVA))).toBeInstanceOf(
        VinculoJaExisteError,
      );
    }
    expect(await capturarErro(caso.executar(conta, CODIGO_ATIVA))).toBeInstanceOf(
      LimiteExcedidoError,
    );
  });

  describe('evento e rollback', () => {
    it('quando a auditoria falha, o vínculo é desfeito, nenhum evento sai e o erro não é de domínio', async () => {
      await ambiente.poolAdmin.query(`
        create or replace function falha_entrada_ficticia() returns trigger language plpgsql as $$
        begin
          if new.alvo_tipo = 'vinculo' then raise exception 'falha simulada na auditoria'; end if;
          return new;
        end $$`);
      await ambiente.poolAdmin.query(`
        create trigger falha_entrada_ficticia before insert on auditoria
        for each row execute function falha_entrada_ficticia()`);
      try {
        const conta = await novaConta();
        const antes = eventosRecebidos.length;

        const erro = await capturarErro(caso.executar(conta, CODIGO_ATIVA));

        expect(erro).not.toBeInstanceOf(VinculoJaExisteError);
        expect(erro).not.toBeInstanceOf(BarbeariaNaoEncontradaError);
        expect(await contarVinculos(conta)).toBe(0);
        expect(eventosRecebidos.length).toBe(antes);
      } finally {
        await ambiente.poolAdmin.query(
          'drop trigger if exists falha_entrada_ficticia on auditoria',
        );
        await ambiente.poolAdmin.query('drop function if exists falha_entrada_ficticia()');
      }
    });
  });
});
