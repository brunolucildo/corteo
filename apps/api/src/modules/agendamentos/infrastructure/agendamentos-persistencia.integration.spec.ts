import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import {
  AGORA,
  BARBEARIA_A,
  BARBEARIA_B,
  capturarErro,
  codigoDoErro,
  comoAplicacao,
  criarProfissional,
  criarServico,
  esperarBloqueio,
  executarServico,
  jornadaCompleta,
  montar,
  pedido,
  prepararCenario,
  restricaoDoErro,
  semearAgendamento,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RepositorioAgendamentoPostgres } from './repositorio-agendamento-postgres.js';
import { ConflitoDeHorarioError, RegraVioladaError } from '../domain/erros.js';
import type { EventoDeAgendamento } from '../../../shared/eventos.js';

// Dados FICTÍCIOS. Spec 0011 em PostgreSQL real, pelo papel da aplicação (corteo_app), com o módulo Nest
// real: restrição de sobreposição, concorrência, grants, RLS, FKs entre barbearias, itens, eventos e
// auditoria no commit e no rollback.
const ACESSO_NEGADO = '42501';
const CHAVE_ESTRANGEIRA = '23503';
const CONFLITO_EXCLUSAO = '23P01';
const RESTRICAO = 'agendamento_sem_sobreposicao';
const INDISPONIVEL = 'Cliente, profissional ou serviço indisponível.';
const FORA_DO_HORARIO = 'O profissional não atende neste horário.';

const DIA = '2027-01-11';
const iso = (hora: string, dia = DIA, offset = '-03:00') => `${dia}T${hora}:00${offset}`;

function eventosDe(eventos: readonly unknown[], id: string): EventoDeAgendamento[] {
  return eventos.filter(
    (e): e is EventoDeAgendamento =>
      typeof e === 'object' && e !== null && 'agendamentoId' in e && e.agendamentoId === id,
  );
}

describe('agendamentos: persistência, concorrência, grants, RLS, FKs, itens, eventos e auditoria (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let m: Montagem;
  let c: Cenario;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    c = await prepararCenario(ambiente.poolAdmin);
    m = await montar(ambiente);
  });

  afterAll(async () => {
    await m?.fechar();
    await ambiente?.parar();
  });

  /** Profissional novo (jornada 08–20 e os serviços da barbearia A) para isolar cada teste. */
  async function novoProfissional(nome: string): Promise<string> {
    const id = await criarProfissional(ambiente.poolAdmin, BARBEARIA_A, nome);
    await jornadaCompleta(ambiente.poolAdmin, BARBEARIA_A, id);
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, c.corteA);
    await executarServico(ambiente.poolAdmin, BARBEARIA_A, id, c.barbaA);
    return id;
  }

  /** Criação pelo administrador, cliente A, corte (30 min) salvo se informado. */
  function criarAdmin(
    profissional: string,
    hora: string,
    extra: Partial<Record<'servicoIds' | 'observacoes' | 'chave', unknown>> = {},
  ) {
    return m.criar.executar({
      barbeariaId: BARBEARIA_A,
      contaId: c.contaAdmin,
      papel: 'administrador',
      entrada: pedido({
        clienteId: c.clienteA,
        profissionalId: profissional,
        servicoIds: [c.corteA],
        inicio: iso(hora),
        ...extra,
      }),
    });
  }

  /** Contagens globais das tabelas que a criação grava: qualquer linha a mais seria vazamento. */
  async function totais(): Promise<Record<string, number>> {
    const tabelas = [
      'agendamento',
      'agendamento_item',
      'agendamento_historico_status',
      'evento_dominio',
    ];
    const resultado: Record<string, number> = {};
    for (const tabela of tabelas) resultado[tabela] = await contar(tabela, []);
    resultado['auditoria_agendamentos'] = await contar(
      "auditoria where grupo = 'agendamentos'",
      [],
    );
    return resultado;
  }

  async function contar(sql: string, valores: unknown[]): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      `select count(*)::int as n from ${sql}`,
      valores,
    );
    return r.rows[0]?.n ?? -1;
  }

  describe('sobreposição: restrição EXCLUDE', () => {
    it('pg_constraint: EXCLUDE gist por barbearia e profissional, só para status diferente de cancelado', async () => {
      const r = await ambiente.poolAdmin.query<{ contype: string; definicao: string }>(
        `select contype::text, pg_get_constraintdef(oid) as definicao
           from pg_constraint
          where conrelid = 'agendamento'::regclass and conname = $1`,
        [RESTRICAO],
      );
      expect(r.rows).toHaveLength(1);
      const [linha] = r.rows;
      expect(linha?.contype).toBe('x');
      expect(linha?.definicao).toMatch(/EXCLUDE USING gist/);
      expect(linha?.definicao).toMatch(/tenant_id WITH =/);
      expect(linha?.definicao).toMatch(/profissional_id WITH =/);
      expect(linha?.definicao).toMatch(/tstzrange\(inicio, fim, '\[\)'::text\) WITH &&/);
      expect(linha?.definicao).toMatch(/status <> 'cancelado'/);
    });

    it('borda: termina às 10:30 não impede começar às 10:30; começar às 10:15 ou às 09:45 (fim 10:15) é 409', async () => {
      const prof = await novoProfissional('Borda');
      await criarAdmin(prof, '10:00');
      await expect(criarAdmin(prof, '10:30')).resolves.toMatchObject({ status: 'agendado' });
      await expect(criarAdmin(prof, '10:15')).rejects.toBeInstanceOf(ConflitoDeHorarioError);
      await expect(criarAdmin(prof, '09:45')).rejects.toBeInstanceOf(ConflitoDeHorarioError);
    });

    it('o tempo adicional entra na ocupação: fim = início + duração + maior adicional', async () => {
      const prof = await novoProfissional('Adicional');
      const comAdicional = await criarServico(ambiente.poolAdmin, BARBEARIA_A, c.categoriaA, {
        nome: 'Com adicional',
        duracao: 30,
        adicional: 15,
      });
      await executarServico(ambiente.poolAdmin, BARBEARIA_A, prof, comAdicional);
      const criado = await criarAdmin(prof, '10:00', { servicoIds: [comAdicional] });
      expect(criado.fim.toISOString()).toBe('2027-01-11T13:45:00.000Z');
      await expect(criarAdmin(prof, '10:40')).rejects.toBeInstanceOf(ConflitoDeHorarioError);
      await expect(criarAdmin(prof, '10:45')).resolves.toMatchObject({ status: 'agendado' });
    });

    it.each(['agendado', 'confirmado', 'em_atendimento', 'concluido', 'cliente_ausente'])(
      'status %s ocupa o horário: criação sobreposta é 409',
      async (status) => {
        const prof = await novoProfissional(`Ocupa ${status}`);
        await semearAgendamento(ambiente.poolAdmin, {
          barbearia: BARBEARIA_A,
          cliente: c.clienteA,
          profissional: prof,
          inicio: new Date('2027-01-11T13:00:00Z'),
          fim: new Date('2027-01-11T13:30:00Z'),
          status,
        });
        await expect(criarAdmin(prof, '10:10')).rejects.toBeInstanceOf(ConflitoDeHorarioError);
      },
    );

    it('só o cancelado libera: semeado como cancelado, a criação no mesmo horário passa', async () => {
      const prof = await novoProfissional('Cancelado libera');
      await semearAgendamento(ambiente.poolAdmin, {
        barbearia: BARBEARIA_A,
        cliente: c.clienteA,
        profissional: prof,
        inicio: new Date('2027-01-11T13:00:00Z'),
        fim: new Date('2027-01-11T13:30:00Z'),
        status: 'cancelado',
      });
      await expect(criarAdmin(prof, '10:00')).resolves.toMatchObject({ status: 'agendado' });
    });

    it('SQL direto: T1 insere e segura; T2 insere sobreposto, espera e, após o COMMIT de T1, recebe 23P01 da restrição', async () => {
      const prof = await novoProfissional('SQL direto');
      const t1 = await m.pool.connect();
      const t2 = await m.pool.connect();
      const insercao = `insert into agendamento (tenant_id, cliente_id, profissional_id, inicio, fim, status,
          origem, criado_por_conta_id, criado_em, atualizado_em)
        values ($1, $2, $3, $4, $5, 'agendado', 'administrador', $6, now(), now())`;
      const valores = (inicio: string, fim: string) => [
        BARBEARIA_A,
        c.clienteA,
        prof,
        inicio,
        fim,
        c.contaAdmin,
      ];
      try {
        await t1.query('begin');
        await t1.query("select set_config('app.tenant_id', $1, true)", [BARBEARIA_A]);
        await t1.query(insercao, valores('2027-01-11T13:00:00Z', '2027-01-11T13:30:00Z'));

        await t2.query('begin');
        await t2.query("select set_config('app.tenant_id', $1, true)", [BARBEARIA_A]);
        const aguardando = t2
          .query(insercao, valores('2027-01-11T13:15:00Z', '2027-01-11T13:45:00Z'))
          .then(
            () => undefined,
            (erro: unknown) => erro,
          );
        await esperarBloqueio(ambiente.poolAdmin);
        await t1.query('commit');

        const erro = await aguardando;
        expect(codigoDoErro(erro)).toBe(CONFLITO_EXCLUSAO);
        expect(restricaoDoErro(erro)).toBe(RESTRICAO);
        await t2.query('rollback').catch(() => undefined);
      } finally {
        t1.release();
        t2.release();
      }
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(1);
    });
  });

  describe('concorrência', () => {
    it('duas criações simultâneas no mesmo horário e profissional: uma criada e outra 409, com um só registro', async () => {
      const prof = await novoProfissional('Simultaneas');
      const resultados = await Promise.allSettled([
        criarAdmin(prof, '11:00'),
        criarAdmin(prof, '11:00'),
      ]);
      const criados = resultados.filter((r) => r.status === 'fulfilled');
      const recusados = resultados.filter((r) => r.status === 'rejected');
      expect(criados).toHaveLength(1);
      expect(recusados).toHaveLength(1);
      expect((recusados[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflitoDeHorarioError);
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(1);
    });

    it('folga criada enquanto a criação espera a trava: a criação recusa (422) e nada é gravado', async () => {
      const prof = await novoProfissional('Folga concorrente');
      const seguradora = await ambiente.poolAdmin.connect();
      try {
        await seguradora.query('begin');
        await seguradora.query('select id from profissional where id = $1 for no key update', [
          prof,
        ]);
        const criacao = capturarErro(criarAdmin(prof, '10:00'));
        await esperarBloqueio(ambiente.poolAdmin);
        await seguradora.query(
          `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
           values ($1, $2, now(), '2027-01-11', now())`,
          [BARBEARIA_A, prof],
        );
        await seguradora.query('commit');
        const erro = await criacao;
        expect(erro).toBeInstanceOf(RegraVioladaError);
        expect((erro as RegraVioladaError).message).toBe(FORA_DO_HORARIO);
      } finally {
        seguradora.release();
      }
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(0);
    });

    it('profissional desativado enquanto a criação espera: a criação recusa (422) e nada é gravado', async () => {
      const prof = await novoProfissional('Desativado concorrente');
      const seguradora = await ambiente.poolAdmin.connect();
      try {
        await seguradora.query('begin');
        await seguradora.query('select id from profissional where id = $1 for no key update', [
          prof,
        ]);
        const criacao = capturarErro(criarAdmin(prof, '10:00'));
        await esperarBloqueio(ambiente.poolAdmin);
        await seguradora.query('update profissional set ativo = false where id = $1', [prof]);
        await seguradora.query('commit');
        const erro = await criacao;
        expect(erro).toBeInstanceOf(RegraVioladaError);
        expect((erro as RegraVioladaError).message).toBe(INDISPONIVEL);
      } finally {
        seguradora.release();
      }
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(0);
    });

    it('dois cancelamentos simultâneos: ambos 200 com o mesmo estado, uma só mudança e um só evento', async () => {
      const prof = await novoProfissional('Cancelamentos');
      const criado = await criarAdmin(prof, '15:00');
      const cancelar = () =>
        m.cancelar.executar({
          barbeariaId: BARBEARIA_A,
          contaId: c.contaAdmin,
          papel: 'administrador',
          id: criado.id,
          motivo: 'Motivo fictício',
        });
      const [a, b] = await Promise.all([cancelar(), cancelar()]);
      expect(a.status).toBe('cancelado');
      expect(b.status).toBe('cancelado');
      expect(a.historico.filter((h) => h.statusNovo === 'cancelado')).toHaveLength(1);
      expect(b.historico.filter((h) => h.statusNovo === 'cancelado')).toHaveLength(1);
      expect(eventosDe(m.publicador.eventos, criado.id).map((e) => e.nome)).toEqual([
        'AgendamentoCriado',
        'AgendamentoCancelado',
      ]);
      expect(
        await contar(
          "agendamento_historico_status where agendamento_id = $1 and status_novo = 'cancelado'",
          [criado.id],
        ),
      ).toBe(1);
      expect(
        await contar(
          "auditoria where grupo = 'agendamentos' and acao = 'agendamento.cancelado' and alvo_id = $1",
          [criado.id],
        ),
      ).toBe(1);
    });

    it('duas repetições simultâneas com a mesma Idempotency-Key: dois 201 para o mesmo agendamento e um só registro', async () => {
      const prof = await novoProfissional('Chave simultanea');
      const chave = 'chave-sim-0011';
      const [a, b] = await Promise.all([
        criarAdmin(prof, '16:00', { chave }),
        criarAdmin(prof, '16:00', { chave }),
      ]);
      expect(a.id).toBe(b.id);
      expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(1);
      expect(eventosDe(m.publicador.eventos, a.id).map((e) => e.nome)).toEqual([
        'AgendamentoCriado',
      ]);
    });
  });

  describe('grants, RLS e chaves estrangeiras entre barbearias', () => {
    it('papel da aplicação não altera nem apaga o que é fato: cliente, origem, autor, item e histórico', async () => {
      const prof = await novoProfissional('Grants');
      const criado = await criarAdmin(prof, '17:00');
      const tentativas: Array<[string, string]> = [
        ['update agendamento set cliente_id = gen_random_uuid() where id = $1', criado.id],
        ["update agendamento set origem = 'cliente' where id = $1", criado.id],
        ['update agendamento set criado_por_conta_id = gen_random_uuid() where id = $1', criado.id],
        ['delete from agendamento where id = $1', criado.id],
        ["update agendamento_item set nome = 'x' where agendamento_id = $1", criado.id],
        [
          "update agendamento_historico_status set status_novo = 'x' where agendamento_id = $1",
          criado.id,
        ],
        ['delete from agendamento_historico_status where agendamento_id = $1', criado.id],
        ["update evento_dominio set dados = '{}' where agregado_id = $1", criado.id],
        ['delete from evento_dominio where agregado_id = $1', criado.id],
      ];
      for (const [sql, valor] of tentativas) {
        const erro = await capturarErro(
          comoAplicacao(m.pool, BARBEARIA_A, (cliente) => cliente.query(sql, [valor])),
        );
        expect(codigoDoErro(erro), sql).toBe(ACESSO_NEGADO);
      }
    });

    it('papel da aplicação pode mudar status e motivo do agendamento (e só eles)', async () => {
      const prof = await novoProfissional('Grants positivos');
      const criado = await criarAdmin(prof, '18:00');
      const r = await comoAplicacao(m.pool, BARBEARIA_A, (cliente) =>
        cliente.query(
          "update agendamento set status = 'cancelado', motivo_cancelamento = 'x', atualizado_em = now() where id = $1",
          [criado.id],
        ),
      );
      expect(r.rowCount).toBe(1);
    });

    it('RLS: a barbearia B não enxerga, não altera e não grava agendamento da barbearia A', async () => {
      const prof = await novoProfissional('RLS');
      const criado = await criarAdmin(prof, '19:00');
      const visto = await comoAplicacao(m.pool, BARBEARIA_B, (cliente) =>
        cliente.query('select id from agendamento where id = $1', [criado.id]),
      );
      expect(visto.rowCount).toBe(0);
      const alterado = await comoAplicacao(m.pool, BARBEARIA_B, (cliente) =>
        cliente.query("update agendamento set status = 'cancelado' where id = $1", [criado.id]),
      );
      expect(alterado.rowCount).toBe(0);
      const erro = await capturarErro(
        comoAplicacao(m.pool, BARBEARIA_B, (cliente) =>
          cliente.query(
            `insert into agendamento (tenant_id, cliente_id, profissional_id, inicio, fim, status, origem,
               criado_por_conta_id, criado_em, atualizado_em)
             values ($1, $2, $3, now(), now() + interval '30 minutes', 'agendado', 'administrador', $4, now(), now())`,
            [BARBEARIA_A, c.clienteA, prof, c.contaAdminB],
          ),
        ),
      );
      expect(codigoDoErro(erro)).toBe(ACESSO_NEGADO);
    });

    it('FK composta: agendamento de A não referencia cliente nem profissional de B; item não referencia serviço de B', async () => {
      const prof = await novoProfissional('FK');
      const criado = await criarAdmin(prof, '19:00');
      const insercao = (cliente: string, profissional: string) =>
        comoAplicacao(m.pool, BARBEARIA_A, (conexao) =>
          conexao.query(
            `insert into agendamento (tenant_id, cliente_id, profissional_id, inicio, fim, status, origem,
               criado_por_conta_id, criado_em, atualizado_em)
             values ($1, $2, $3, '2027-02-01T10:00:00Z', '2027-02-01T10:30:00Z', 'agendado', 'administrador', $4, now(), now())`,
            [BARBEARIA_A, cliente, profissional, c.contaAdmin],
          ),
        );
      expect(codigoDoErro(await capturarErro(insercao(c.clienteB, prof)))).toBe(CHAVE_ESTRANGEIRA);
      expect(codigoDoErro(await capturarErro(insercao(c.clienteA, c.profissionalB)))).toBe(
        CHAVE_ESTRANGEIRA,
      );
      const item = await capturarErro(
        comoAplicacao(m.pool, BARBEARIA_A, (conexao) =>
          conexao.query(
            `insert into agendamento_item (tenant_id, agendamento_id, servico_id, posicao, nome, preco_centavos,
               duracao_minutos, tempo_adicional_minutos)
             values ($1, $2, $3, 1, 'Corte B', 100, 30, 0)`,
            [BARBEARIA_A, criado.id, c.corteB],
          ),
        ),
      );
      expect(codigoDoErro(item)).toBe(CHAVE_ESTRANGEIRA);
    });

    it('casos de uso: cliente, profissional ou serviço de outra barbearia são 422 com a mesma mensagem', async () => {
      const prof = await novoProfissional('Entre barbearias');
      const mensagens: string[] = [];
      for (const entrada of [
        { clienteId: c.clienteB, profissionalId: prof, servicoIds: [c.corteA] },
        { clienteId: c.clienteA, profissionalId: c.profissionalB, servicoIds: [c.corteA] },
        { clienteId: c.clienteA, profissionalId: prof, servicoIds: [c.corteB] },
      ]) {
        const erro = await capturarErro(
          m.criar.executar({
            barbeariaId: BARBEARIA_A,
            contaId: c.contaAdmin,
            papel: 'administrador',
            entrada: pedido({ ...entrada, inicio: iso('10:00') }),
          }),
        );
        expect(erro).toBeInstanceOf(RegraVioladaError);
        mensagens.push((erro as RegraVioladaError).message);
      }
      expect(new Set(mensagens)).toEqual(new Set([INDISPONIVEL]));
    });

    it('o item é a cópia do momento: preço e duração alterados depois não mudam o agendamento', async () => {
      const prof = await novoProfissional('Item congelado');
      const criado = await criarAdmin(prof, '11:30');
      await ambiente.poolAdmin.query(
        'update servico set preco_centavos = 9999, duracao_minutos = 99 where id = $1',
        [c.corteA],
      );
      const lido = await m.consultar.executar(
        BARBEARIA_A,
        c.contaAdmin,
        'administrador',
        criado.id,
      );
      expect(lido.itens).toEqual([
        expect.objectContaining({ servicoId: c.corteA, precoCentavos: 4000, duracaoMinutos: 30 }),
      ]);
      expect(lido.fim.getTime()).toBe(criado.fim.getTime());
      await ambiente.poolAdmin.query(
        'update servico set preco_centavos = 4000, duracao_minutos = 30 where id = $1',
        [c.corteA],
      );
    });
  });

  describe('eventos e auditoria: no commit e no rollback', () => {
    it('criação do administrador grava evento com exatamente sete campos e auditoria, na mesma transação', async () => {
      const prof = await novoProfissional('Evento admin');
      const criado = await criarAdmin(prof, '08:00');
      const linhas = await ambiente.poolAdmin.query<{
        dados: Record<string, unknown>;
        tipo: string;
        agregado_id: string;
      }>('select tipo, agregado_id, dados from evento_dominio where agregado_id = $1', [criado.id]);
      expect(linhas.rows).toHaveLength(1);
      expect(linhas.rows[0]?.tipo).toBe('AgendamentoCriado');
      expect(Object.keys(linhas.rows[0]?.dados ?? {}).sort()).toEqual([
        'agendamentoId',
        'atorContaId',
        'atorPapel',
        'clienteId',
        'fim',
        'inicio',
        'profissionalId',
      ]);
      const auditados = await ambiente.poolAdmin.query<{ acao: string; detalhes: unknown }>(
        "select acao, detalhes from auditoria where grupo = 'agendamentos' and alvo_id = $1",
        [criado.id],
      );
      expect(auditados.rows).toEqual([{ acao: 'agendamento.criado', detalhes: null }]);
    });

    it('criação pelo cliente grava evento com ator cliente e NÃO audita', async () => {
      const prof = await novoProfissional('Evento cliente');
      // Dentro da janela de 7 dias do cliente (spec 0012).
      m.relogio.definir(new Date('2027-01-05T12:00:00.000Z'));
      const criado = await m.criar.executar({
        barbeariaId: BARBEARIA_A,
        contaId: c.contaClienteA,
        papel: 'cliente',
        entrada: pedido({ profissionalId: prof, servicoIds: [c.corteA], inicio: iso('09:00') }),
      });
      const evento = await ambiente.poolAdmin.query<{ dados: { atorPapel: string } }>(
        'select dados from evento_dominio where agregado_id = $1',
        [criado.id],
      );
      expect(evento.rows[0]?.dados.atorPapel).toBe('cliente');
      expect(
        await contar("auditoria where grupo = 'agendamentos' and alvo_id = $1", [criado.id]),
      ).toBe(0);
      m.relogio.definir(AGORA);
    });

    it('falha no último passo (auditoria) desfaz agendamento, itens, histórico e evento; nada é publicado', async () => {
      class RepositorioComFalhaNaAuditoria extends RepositorioAgendamentoPostgres {
        override auditar(): Promise<void> {
          return Promise.reject(new Error('falha_forcada_no_ultimo_passo'));
        }
      }
      const falha = await montar(ambiente, {
        repositorio: () => new RepositorioComFalhaNaAuditoria(),
      });
      try {
        const prof = await novoProfissional('Rollback');
        const antes = await totais();
        const erro = await capturarErro(
          falha.criar.executar({
            barbeariaId: BARBEARIA_A,
            contaId: c.contaAdmin,
            papel: 'administrador',
            entrada: pedido({
              clienteId: c.clienteA,
              profissionalId: prof,
              servicoIds: [c.corteA],
              inicio: iso('12:00'),
            }),
          }),
        );
        expect((erro as Error).message).toBe('falha_forcada_no_ultimo_passo');
        expect(await contar('agendamento where profissional_id = $1', [prof])).toBe(0);
        expect(await totais()).toEqual(antes);
        expect(falha.publicador.eventos).toEqual([]);
      } finally {
        await falha.fechar();
      }
    });

    it('observações e motivo são sentinelas: não entram no evento nem na auditoria', async () => {
      const prof = await novoProfissional('Sentinela evento');
      const sentinelaObs = 'SENTINELA-OBS-EVT-7f3a91';
      const sentinelaMotivo = 'SENTINELA-MOT-EVT-7f3a91';
      const criado = await criarAdmin(prof, '13:00', { observacoes: sentinelaObs });
      await m.cancelar.executar({
        barbeariaId: BARBEARIA_A,
        contaId: c.contaAdmin,
        papel: 'administrador',
        id: criado.id,
        motivo: sentinelaMotivo,
      });
      const texto = await ambiente.poolAdmin.query<{ t: string }>(
        `select string_agg(t, ' ') as t from (
           select dados::text as t from evento_dominio where agregado_id = $1
           union all select coalesce(detalhes::text, '') from auditoria where alvo_id = $1
         ) x`,
        [criado.id],
      );
      expect(texto.rows[0]?.t ?? '').not.toContain(sentinelaObs);
      expect(texto.rows[0]?.t ?? '').not.toContain(sentinelaMotivo);
    });
  });

  describe('fuso e horário de verão (America/New_York, 14/03/2027)', () => {
    it('jornada de domingo 01:00–04:00 local: criar 01:30 com 60 min grava 06:30Z a 07:30Z (duração real)', async () => {
      const prof = await criarProfissional(ambiente.poolAdmin, BARBEARIA_B, 'DST');
      await ambiente.poolAdmin.query(
        `insert into jornada_faixa (tenant_id, profissional_id, criado_em, dia_semana, inicio_minuto, fim_minuto)
         values ($1, $2, now(), 0, 60, 240)`,
        [BARBEARIA_B, prof],
      );
      const longo = await criarServico(ambiente.poolAdmin, BARBEARIA_B, c.categoriaB, {
        nome: 'Longo B',
        duracao: 60,
      });
      await executarServico(ambiente.poolAdmin, BARBEARIA_B, prof, longo);
      const criar = (hora: string) =>
        m.criar.executar({
          barbeariaId: BARBEARIA_B,
          contaId: c.contaAdminB,
          papel: 'administrador',
          entrada: pedido({
            clienteId: c.clienteB,
            profissionalId: prof,
            servicoIds: [longo],
            inicio: `2027-03-14T${hora}:00-05:00`,
          }),
        });
      const criado = await criar('01:30');
      expect(criado.inicio.toISOString()).toBe('2027-03-14T06:30:00.000Z');
      expect(criado.fim.toISOString()).toBe('2027-03-14T07:30:00.000Z');
      // 03:45 EDT (07:45Z) + 30 min = 08:15Z, depois do fim da jornada (04:00 EDT = 08:00Z).
      const fora = await capturarErro(
        m.criar.executar({
          barbeariaId: BARBEARIA_B,
          contaId: c.contaAdminB,
          papel: 'administrador',
          entrada: pedido({
            clienteId: c.clienteB,
            profissionalId: prof,
            servicoIds: [longo],
            inicio: '2027-03-14T03:45:00-04:00',
          }),
        }),
      );
      expect(fora).toBeInstanceOf(RegraVioladaError);
      expect((fora as RegraVioladaError).message).toBe(FORA_DO_HORARIO);
    });
  });
});
