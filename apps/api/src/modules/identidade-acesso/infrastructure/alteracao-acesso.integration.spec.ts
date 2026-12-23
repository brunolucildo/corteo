import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { PublicadorEventosEmProcesso } from '../../../infrastructure/publicador-eventos-em-processo.js';
import type { MudancaAcesso } from '../domain/acessos.js';
import type { VinculoDeClienteCriado } from '../../../shared/eventos.js';
import { AlterarAcesso } from '../application/alterar-acesso.js';
import {
  AcessoNaoEncontradoError,
  AtorSemPermissaoError,
  UltimoAdministradorError,
} from '../application/erros.js';
import { AlteracaoAcessoPostgres } from './repositorio-vinculo-postgres.js';

// Dados FICTÍCIOS. Cada cenário cria barbearia e contas próprias.
const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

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

describe('PATCH /v1/acessos/{id}: alteração de acesso (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let caso: AlterarAcesso;
  const relogio = new RelogioFixo();
  const eventosRecebidos: string[] = [];

  async function novaBarbearia(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Alteracao Ficticia', $1, 'UTC', true) returning id`,
      [codigoAleatorio()],
    );
    return r.rows[0]!.id;
  }

  async function novaConta(): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Pessoa Ficticia', `alt.${randomUUID()}@exemplo.invalid`, '$argon2id$ficticio'],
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

  async function estado(
    vinculoId: string,
  ): Promise<{ papel: string; ativo: boolean; atualizadoEm: string }> {
    const r = await ambiente.poolAdmin.query<{
      papel: string;
      ativo: boolean;
      atualizado_em: string;
    }>('select papel, ativo, atualizado_em::text from vinculo where id = $1', [vinculoId]);
    const l = r.rows[0]!;
    return { papel: l.papel, ativo: l.ativo, atualizadoEm: l.atualizado_em };
  }

  async function administradoresAtivos(barbearia: string): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      `select count(*)::int as n from vinculo
        where tenant_id = $1 and papel = 'administrador' and ativo = true`,
      [barbearia],
    );
    return r.rows[0]!.n;
  }

  async function auditoriaDo(
    vinculoId: string,
  ): Promise<{ acao: string; detalhes: unknown; ator_conta_id: string | null }[]> {
    const r = await ambiente.poolAdmin.query<{
      acao: string;
      detalhes: unknown;
      ator_conta_id: string | null;
    }>(
      `select acao, detalhes, ator_conta_id from auditoria
        where alvo_id = $1 order by ocorrida_em, id`,
      [vinculoId],
    );
    return r.rows;
  }

  function pedido(
    barbearia: string,
    ator: { vinculo: string; conta: string },
    alvo: string,
    mudanca: MudancaAcesso,
  ) {
    return {
      barbeariaId: barbearia,
      ator: { vinculoId: ator.vinculo, contaId: ator.conta },
      alvoId: alvo,
      mudanca,
    };
  }

  function em(instante: string): void {
    relogio.definir(new Date(instante));
  }

  beforeAll(async () => {
    em('2026-12-23T12:00:00.000Z');
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 8 });
    pool.on('error', () => undefined);
    const publicador = new PublicadorEventosEmProcesso();
    publicador.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', async (evento) => {
      eventosRecebidos.push(evento.vinculoId);
    });
    caso = new AlterarAcesso(
      new AlteracaoAcessoPostgres(new ExecutorTransacionalPostgres(pool)),
      publicador,
      relogio,
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('corrida entre dois administradores: sobra sempre um, nas várias rodadas', async () => {
    // Mudanças cruzadas, repetidas. Em cada rodada, os dois agem ao mesmo tempo; a regra do último
    // administrador ativo tem que valer mesmo com a corrida.
    const mudancas: MudancaAcesso[] = [
      { papel: 'cliente' },
      { ativo: false },
      { papel: 'barbeiro', ativo: false },
    ];
    for (let rodada = 0; rodada < 12; rodada++) {
      em(`2026-12-23T12:${String(rodada).padStart(2, '0')}:00.000Z`);
      const barbearia = await novaBarbearia();
      const contaUm = await novaConta();
      const contaDois = await novaConta();
      const adminUm = await vincular(barbearia, contaUm, 'administrador');
      const adminDois = await vincular(barbearia, contaDois, 'administrador');
      const mudanca = mudancas[rodada % mudancas.length]!;

      const resultados = await Promise.allSettled([
        caso.executar(pedido(barbearia, { vinculo: adminUm, conta: contaUm }, adminDois, mudanca)),
        caso.executar(
          pedido(barbearia, { vinculo: adminDois, conta: contaDois }, adminUm, mudanca),
        ),
      ]);

      const ok = resultados.filter((r) => r.status === 'fulfilled');
      const recusados = resultados.filter(
        (r) => r.status === 'rejected',
      ) as PromiseRejectedResult[];
      expect(ok, `rodada ${rodada}`).toHaveLength(1);
      expect(recusados).toHaveLength(1);
      expect(
        recusados[0]!.reason instanceof UltimoAdministradorError ||
          recusados[0]!.reason instanceof AtorSemPermissaoError,
        `rodada ${rodada}: motivo inesperado`,
      ).toBe(true);
      expect(await administradoresAtivos(barbearia), `rodada ${rodada}`).toBe(1);
    }
  }, 120_000);

  it('vínculo de outra barbearia é 404 (não altera nada)', async () => {
    const barbeariaX = await novaBarbearia();
    const barbeariaY = await novaBarbearia();
    const contaAdmin = await novaConta();
    const adminX = await vincular(barbeariaX, contaAdmin, 'administrador');
    const contaAlheia = await novaConta();
    const alheio = await vincular(barbeariaY, contaAlheia, 'barbeiro');
    const antes = await estado(alheio);

    const erro = await capturarErro(
      caso.executar(
        pedido(barbeariaX, { vinculo: adminX, conta: contaAdmin }, alheio, { ativo: false }),
      ),
    );

    expect(erro).toBeInstanceOf(AcessoNaoEncontradoError);
    expect(await estado(alheio)).toEqual(antes);
    expect(await auditoriaDo(alheio)).toEqual([]);
  });

  it('ator sem ser administrador ativo nesta barbearia é recusado', async () => {
    const barbearia = await novaBarbearia();
    const contaBarbeiro = await novaConta();
    const barbeiro = await vincular(barbearia, contaBarbeiro, 'barbeiro');
    const contaAlvo = await novaConta();
    const alvo = await vincular(barbearia, contaAlvo, 'cliente');

    const erro = await capturarErro(
      caso.executar(
        pedido(barbearia, { vinculo: barbeiro, conta: contaBarbeiro }, alvo, { ativo: false }),
      ),
    );

    expect(erro).toBeInstanceOf(AtorSemPermissaoError);
  });

  it('repetir o mesmo PATCH não grava auditoria nem muda atualizado_em', async () => {
    const barbearia = await novaBarbearia();
    const contaAdmin = await novaConta();
    const admin = await vincular(barbearia, contaAdmin, 'administrador');
    const contaAlvo = await novaConta();
    em('2026-12-23T13:00:00.000Z');
    const alvo = await vincular(barbearia, contaAlvo, 'barbeiro');
    const ator = { vinculo: admin, conta: contaAdmin };

    em('2026-12-23T13:05:00.000Z');
    await caso.executar(pedido(barbearia, ator, alvo, { papel: 'cliente' }));
    const depois1 = await estado(alvo);
    const aud1 = await auditoriaDo(alvo);
    expect(depois1.papel).toBe('cliente');
    expect(aud1).toHaveLength(1);

    // Mesmo pedido, outro instante: não é mudança real.
    em('2026-12-23T13:09:00.000Z');
    const repetido = await caso.executar(pedido(barbearia, ator, alvo, { papel: 'cliente' }));
    expect(repetido.papel).toBe('cliente');
    expect(await estado(alvo)).toEqual(depois1);
    expect(await auditoriaDo(alvo)).toEqual(aud1);

    // Estado já igual (o vínculo já está ativo): não é mudança real.
    em('2026-12-23T13:10:00.000Z');
    await caso.executar(pedido(barbearia, ator, alvo, { ativo: true }));
    expect(await estado(alvo)).toEqual(depois1);
    expect(await auditoriaDo(alvo)).toEqual(aud1);
  });

  it('mudar papel e estado juntos grava 2 registros de auditoria, com o ator e os papéis', async () => {
    const barbearia = await novaBarbearia();
    const contaAdmin = await novaConta();
    const admin = await vincular(barbearia, contaAdmin, 'administrador');
    const contaAlvo = await novaConta();
    const alvo = await vincular(barbearia, contaAlvo, 'barbeiro');

    em('2026-12-23T14:00:00.000Z');
    await caso.executar(
      pedido(barbearia, { vinculo: admin, conta: contaAdmin }, alvo, {
        papel: 'administrador',
        ativo: false,
      }),
    );

    const registros = await auditoriaDo(alvo);
    expect(registros.map((r) => r.acao).sort()).toEqual([
      'vinculo.desativado',
      'vinculo.papel_alterado',
    ]);
    expect(registros.find((r) => r.acao === 'vinculo.papel_alterado')).toMatchObject({
      detalhes: { papelAnterior: 'barbeiro', papelNovo: 'administrador' },
      ator_conta_id: contaAdmin,
    });
    expect(registros.find((r) => r.acao === 'vinculo.desativado')).toMatchObject({
      ator_conta_id: contaAdmin,
    });
    expect(await estado(alvo)).toMatchObject({ papel: 'administrador', ativo: false });
  });

  it('evento só quando o papel passa a cliente (não em outras mudanças nem em reativação de cliente)', async () => {
    const barbearia = await novaBarbearia();
    const contaAdmin = await novaConta();
    const admin = await vincular(barbearia, contaAdmin, 'administrador');
    const ator = { vinculo: admin, conta: contaAdmin };
    const contaBarbeiro = await novaConta();
    const barbeiro = await vincular(barbearia, contaBarbeiro, 'barbeiro');
    const contaCliente = await novaConta();
    const cliente = await vincular(barbearia, contaCliente, 'cliente');

    const antes = eventosRecebidos.length;
    // barbeiro -> cliente: passa a cliente, evento.
    await caso.executar(pedido(barbearia, ator, barbeiro, { papel: 'cliente' }));
    expect(eventosRecebidos.slice(antes)).toEqual([barbeiro]);

    // cliente desativado: não é papel novo de cliente, sem evento.
    await caso.executar(pedido(barbearia, ator, cliente, { ativo: false }));
    // cliente reativado: papel já era cliente, sem evento.
    await caso.executar(pedido(barbearia, ator, cliente, { ativo: true }));
    // administrador -> barbeiro: não vira cliente, sem evento.
    const contaOutro = await novaConta();
    const outroAdmin = await vincular(barbearia, contaOutro, 'administrador');
    await caso.executar(pedido(barbearia, ator, outroAdmin, { papel: 'barbeiro' }));

    expect(eventosRecebidos.slice(antes)).toEqual([barbeiro]);
  });
});
