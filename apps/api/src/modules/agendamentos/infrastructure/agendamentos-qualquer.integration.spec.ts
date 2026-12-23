import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AGORA,
  BARBEARIA_A,
  BARBEARIA_B,
  capturarErro,
  criarProfissional,
  criarServico,
  esperarBloqueio,
  executarServico,
  jornadaCompleta,
  montar,
  pedido,
  prepararCenario,
  semearAgendamento,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import {
  ConflitoDeHorarioError,
  ProfissionalIndisponivelError,
  RegraVioladaError,
} from '../domain/erros.js';

// Dados FICTÍCIOS. "Qualquer profissional" (spec 0012, R6 a R7, §4.5): corrida entre a escolha e a
// gravação, repetição fora da janela e isolamento entre barbearias. Com PostgreSQL real.
//
// A corrida é determinística: uma transação do papel administrativo segura a linha do profissional
// (a mesma trava que a gravação usa) e muda o estado; a criação só avança quando ela confirma.

const DIA = (n: number) => `2027-01-${String(n).padStart(2, '0')}`;
const SP = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);

describe('agendamentos: "qualquer profissional", corrida e isolamento (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let m: Montagem;
  let c: Cenario;
  let serie = 0;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    c = await prepararCenario(ambiente.poolAdmin);
    m = await montar(ambiente);
  }, 180_000);

  afterAll(async () => {
    await m?.fechar();
    await ambiente?.parar();
  });

  beforeEach(() => {
    m.relogio.definir(AGORA);
  });

  const admin = () => ambiente.poolAdmin;

  async function servico(barbearia: string, categoria: string): Promise<string> {
    serie += 1;
    return criarServico(admin(), barbearia, categoria, {
      nome: `Corrida ${serie}`,
      duracao: 30,
      intervalo: 30,
    });
  }

  async function profissional(barbearia: string, servicos: string[]): Promise<string> {
    const id = await criarProfissional(
      admin(),
      barbearia,
      `Prof ${randomUUID().slice(0, 8)}`,
      null,
      true,
    );
    await jornadaCompleta(admin(), barbearia, id, 540, 720);
    for (const s of servicos) await executarServico(admin(), barbearia, id, s);
    return id;
  }

  function ocupar(barbearia: string, prof: string, dia: string, de: string, ate: string) {
    return semearAgendamento(admin(), {
      barbearia,
      cliente: barbearia === BARBEARIA_A ? c.clienteA : c.clienteB,
      profissional: prof,
      inicio: SP(dia, de),
      fim: SP(dia, ate),
      status: 'agendado',
    });
  }

  function criar(
    barbearia: string,
    inicio: Date,
    servicoIds: string[],
    opcoes: { chave?: string; prof?: string; papel?: Papel; conta?: string; cliente?: string } = {},
  ) {
    const papel = opcoes.papel ?? 'administrador';
    const padrao = barbearia === BARBEARIA_A;
    return m.criar.executar({
      barbeariaId: barbearia,
      contaId: opcoes.conta ?? (padrao ? c.contaAdmin : c.contaAdminB),
      papel,
      entrada: pedido({
        clienteId:
          papel === 'cliente' ? undefined : (opcoes.cliente ?? (padrao ? c.clienteA : c.clienteB)),
        profissionalId: opcoes.prof ?? 'qualquer',
        servicoIds,
        inicio: inicio.toISOString(),
        ...(opcoes.chave === undefined ? {} : { chave: opcoes.chave }),
      }),
    });
  }

  /** Agendamento inserido na transação dada (só usado na corrida, para que o banco recuse 23P01). */
  async function inserirNaTransacao(
    tx: PoolClient,
    dia: string,
    prof: string,
    de: string,
    ate: string,
  ): Promise<void> {
    await tx.query(
      `insert into agendamento (tenant_id, cliente_id, profissional_id, inicio, fim, status, origem,
           criado_por_conta_id, criado_em, atualizado_em)
       values ($1, $2, $3, $4, $5, 'agendado', 'administrador', $6, now(), now())`,
      [BARBEARIA_A, c.clienteA, prof, SP(dia, de), SP(dia, ate), c.contaAdmin],
    );
  }

  /** Conta as linhas da agenda de um profissional num dia (todas as situações). */
  async function linhasDoDia(prof: string, dia: string): Promise<number> {
    const r = await admin().query<{ n: number }>(
      'select count(*)::int as n from agendamento where profissional_id = $1 and inicio >= $2 and inicio < $3',
      [prof, SP(dia, '00:00'), SP(dia, '23:59')],
    );
    return r.rows[0]?.n ?? -1;
  }

  /**
   * Segura o profissional na transação do administrador, roda `mudanca` nela, dispara a criação
   * "qualquer" (que já escolheu o candidato) e só então confirma a mudança.
   */
  async function corridaCom(
    mudanca: (tx: PoolClient) => Promise<void>,
    criacao: () => ReturnType<typeof criar>,
  ) {
    const trava = await admin().connect();
    await trava.query('begin');
    try {
      await mudanca(trava);
      const pendente = criacao();
      // A criação precisa estar bloqueada pela trava antes de a mudança confirmar.
      await esperarBloqueio(admin());
      await trava.query('commit');
      return await pendente.then(
        (ok) => ({ ok: true as const, detalhe: ok }),
        (erro: unknown) => ({ ok: false as const, erro }),
      );
    } catch (erro) {
      await trava.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      trava.release();
    }
  }

  describe('corrida entre a escolha e a gravação', () => {
    it('o escolhido (menos atendimentos) foi desativado: vai ao próximo; um registro e um evento', async () => {
      const dia = DIA(11);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      await ocupar(BARBEARIA_A, x, dia, '09:00', '09:30');
      // y não tem nada no dia: é o primeiro candidato.
      const eventosAntes = m.publicador.eventos.length;

      const r = await corridaCom(
        async (tx) => {
          await tx.query('update profissional set ativo = false where id = $1', [y]);
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.detalhe.profissional.id).toBe(x);
      expect(await linhasDoDia(y, dia)).toBe(0);
      expect(await linhasDoDia(x, dia)).toBe(2);
      expect(m.publicador.eventos.length - eventosAntes).toBe(1);
    });

    it('o escolhido recebeu uma folga entre a escolha e a gravação: vai ao próximo', async () => {
      const dia = DIA(12);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      await ocupar(BARBEARIA_A, x, dia, '09:00', '09:30');

      const r = await corridaCom(
        async (tx) => {
          // A mesma trava de linha que a gravação usa: a folga entra antes de ela ler o profissional.
          await tx.query('select id from profissional where id = $1 for no key update', [y]);
          await tx.query(
            `insert into folga (tenant_id, profissional_id, criado_em, data, atualizado_em)
             values ($1, $2, now(), $3, now())`,
            [BARBEARIA_A, y, dia],
          );
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.detalhe.profissional.id).toBe(x);
      expect(await linhasDoDia(y, dia)).toBe(0);
    });

    it('o escolhido deixou de executar o serviço entre a escolha e a gravação: vai ao próximo', async () => {
      const dia = DIA(13);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      await ocupar(BARBEARIA_A, x, dia, '09:00', '09:30');

      const r = await corridaCom(
        async (tx) => {
          await tx.query('select id from profissional where id = $1 for no key update', [y]);
          await tx.query('delete from profissional_servico where profissional_id = $1', [y]);
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.detalhe.profissional.id).toBe(x);
    });

    it('todos saem entre a escolha e a gravação: 409, nenhum registro e nenhum evento', async () => {
      const dia = DIA(14);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      const eventosAntes = m.publicador.eventos.length;

      const r = await corridaCom(
        async (tx) => {
          await tx.query('update profissional set ativo = false where id = any($1::uuid[])', [
            [x, y],
          ]);
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.erro).toBeInstanceOf(ConflitoDeHorarioError);
      expect((await linhasDoDia(x, dia)) + (await linhasDoDia(y, dia))).toBe(0);
      expect(m.publicador.eventos.length).toBe(eventosAntes);
    });

    it('23P01 real: o escolhido ganha agendamento no mesmo horário antes da gravação; vai ao próximo, 1 registro e 1 evento', async () => {
      const dia = DIA(23);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      // x tem um atendimento no dia: y é o primeiro candidato.
      await ocupar(BARBEARIA_A, x, dia, '09:00', '09:30');
      const antes = await linhasDoDia(x, dia);
      const antesY = await linhasDoDia(y, dia);
      const eventosAntes = m.publicador.eventos.length;

      const r = await corridaCom(
        async (tx) => {
          // Mesmo horário, na mesma transação do administrador: a exclusão do banco recusa y (23P01).
          await tx.query('select id from profissional where id = $1 for no key update', [y]);
          await inserirNaTransacao(tx, dia, y, '10:00', '10:30');
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.detalhe.profissional.id).toBe(x);
      expect((await linhasDoDia(x, dia)) - antes).toBe(1);
      // y ficou só com o horário que a transação administrativa criou.
      expect((await linhasDoDia(y, dia)) - antesY).toBe(1);
      expect(m.publicador.eventos.length - eventosAntes).toBe(1);
    });

    it('23P01 nos dois candidatos: 409, nenhum registro novo e nenhum evento', async () => {
      const dia = DIA(24);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      await ocupar(BARBEARIA_A, x, dia, '09:00', '09:30');
      const antes = (await linhasDoDia(x, dia)) + (await linhasDoDia(y, dia));
      const eventosAntes = m.publicador.eventos.length;

      const r = await corridaCom(
        async (tx) => {
          await tx.query('select id from profissional where id = $1 for no key update', [y]);
          await inserirNaTransacao(tx, dia, y, '10:00', '10:30');
          await inserirNaTransacao(tx, dia, x, '10:00', '10:30');
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.erro).toBeInstanceOf(ConflitoDeHorarioError);
      // Só os dois registros inseridos pela transação administrativa; nenhum da criação.
      const depois = (await linhasDoDia(x, dia)) + (await linhasDoDia(y, dia));
      expect(depois - antes).toBe(2);
      expect(m.publicador.eventos.length).toBe(eventosAntes);
    });

    it('um só candidato, e ele sai: 409 (não há outro para tentar)', async () => {
      const dia = DIA(15);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const r = await corridaCom(
        async (tx) => {
          await tx.query('update profissional set ativo = false where id = $1', [x]);
        },
        () => criar(BARBEARIA_A, SP(dia, '10:00'), [s]),
      );
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.erro).toBeInstanceOf(ConflitoDeHorarioError);
    });

    it('a chave repetida depois da corrida devolve o mesmo agendamento, sem evento novo', async () => {
      const dia = DIA(16);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const x = await profissional(BARBEARIA_A, [s]);
      const y = await profissional(BARBEARIA_A, [s]);
      const chave = `corrida-${randomUUID()}`;
      const primeiro = await criar(BARBEARIA_A, SP(dia, '10:00'), [s], { chave });
      const eventos = m.publicador.eventos.length;
      // Depois da criação, o profissional sai: a repetição não reavalia nada.
      await admin().query('update profissional set ativo = false where id = any($1::uuid[])', [
        [x, y],
      ]);
      const repetido = await criar(BARBEARIA_A, SP(dia, '10:00'), [s], { chave });
      expect(repetido.id).toBe(primeiro.id);
      expect(m.publicador.eventos.length).toBe(eventos);
      await admin().query('update profissional set ativo = true where id = any($1::uuid[])', [
        [x, y],
      ]);
    });
  });

  describe('repetição fora da janela', () => {
    it('cliente: a mesma chave, depois de passar o horário, devolve o existente (não é 422)', async () => {
      const dia = DIA(18);
      const s = await servico(BARBEARIA_A, c.categoriaA);
      const prof = await profissional(BARBEARIA_A, [s]);
      const chave = `janela-${randomUUID()}`;
      const cliente = { papel: 'cliente' as const, conta: c.contaClienteA };
      // 17/01 ao meio-dia: 10:00 do dia 18 está dentro da janela (1 h a 7 dias).
      m.relogio.definir(new Date('2027-01-17T12:00:00.000Z'));
      const primeiro = await criar(BARBEARIA_A, SP(dia, '10:00'), [s], {
        chave,
        prof,
        papel: cliente.papel,
        conta: cliente.conta,
      });
      // Depois do horário: a repetição não reavalia a janela nem o passado.
      m.relogio.definir(new Date('2027-01-18T15:00:00.000Z'));
      const repetido = await criar(BARBEARIA_A, SP(dia, '10:00'), [s], {
        chave,
        prof,
        papel: cliente.papel,
        conta: cliente.conta,
      });
      expect(repetido.id).toBe(primeiro.id);
      expect(await linhasDoDia(prof, dia)).toBe(1);
    });
  });

  describe('isolamento entre barbearias na criação', () => {
    it('"qualquer" em B só escolhe profissional de B; um serviço de A em B é 422', async () => {
      const dia = DIA(19);
      const sB = await servico(BARBEARIA_B, c.categoriaB);
      const profB = await profissional(BARBEARIA_B, [sB]);
      // Jornada de 09:00 a 12:00 em Nova York: 10:00 de Nova York é 15:00 UTC.
      const criado = await criar(BARBEARIA_B, new Date(`${dia}T10:00:00-05:00`), [sB], {
        conta: c.contaAdminB,
      });
      expect(criado.profissional.id).toBe(profB);

      expect(
        await capturarErro(
          criar(BARBEARIA_B, new Date(`${dia}T11:00:00-05:00`), [c.corteA], {
            conta: c.contaAdminB,
          }),
        ),
      ).toBeInstanceOf(RegraVioladaError);
    });

    it('"qualquer" em A nunca devolve profissional de B, e um serviço de B em A é 422', async () => {
      const dia = DIA(20);
      const sA = await servico(BARBEARIA_A, c.categoriaA);
      const profA = await profissional(BARBEARIA_A, [sA]);
      const criado = await criar(BARBEARIA_A, SP(dia, '10:00'), [sA]);
      expect(criado.profissional.id).toBe(profA);
      expect(criado.profissional.id).not.toBe(c.profissionalB);
      expect(await capturarErro(criar(BARBEARIA_A, SP(dia, '11:00'), [c.corteB]))).toBeInstanceOf(
        RegraVioladaError,
      );
    });

    it('consulta: o agendamento de A não tira horário de B, e um serviço de A na consulta de B é 422', async () => {
      const dia = DIA(22);
      const erro = await capturarErro(
        m.horarios.executar({
          barbeariaId: BARBEARIA_B,
          contaId: c.contaAdminB,
          papel: 'administrador',
          filtro: { data: dia, servicoIds: [c.corteA], profissionalId: 'qualquer' },
        }),
      );
      expect(erro).toBeInstanceOf(RegraVioladaError);

      await criar(BARBEARIA_A, SP(dia, '10:00'), [c.corteA], { prof: c.profissionalA });
      const deB = await m.horarios.executar({
        barbeariaId: BARBEARIA_B,
        contaId: c.contaAdminB,
        papel: 'administrador',
        filtro: { data: dia, servicoIds: [c.corteB], profissionalId: 'qualquer' },
      });
      // Jornada de Nova York de 08:00 às 20:00: 10:00 local continua livre em B.
      expect(deB.inicios.map((i) => i.hora)).toContain('10:00');
      const deA = await m.horarios.executar({
        barbeariaId: BARBEARIA_A,
        contaId: c.contaAdmin,
        papel: 'administrador',
        filtro: { data: dia, servicoIds: [c.corteA], profissionalId: c.profissionalA },
      });
      expect(deA.inicios.map((i) => i.hora)).not.toContain('10:00');
    });

    it('profissional de B informado em A é 422 (não existe na barbearia)', async () => {
      const dia = DIA(21);
      const sA = await servico(BARBEARIA_A, c.categoriaA);
      await profissional(BARBEARIA_A, [sA]);
      const erro = await capturarErro(
        criar(BARBEARIA_A, SP(dia, '10:00'), [sA], { prof: c.profissionalB }),
      );
      expect(erro).toBeInstanceOf(ProfissionalIndisponivelError);
    });
  });
});
