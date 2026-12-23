import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AGORA,
  BARBEARIA_A,
  BARBEARIA_B,
  capturarErro,
  criarProfissional,
  criarServico,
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
import { ConflitoDeHorarioError, RegraVioladaError } from '../domain/erros.js';

// Dados FICTÍCIOS. Coerência (spec 0012, §6): TODO início oferecido pela consulta é aceito pela
// criação, com o mesmo relógio, e cancelar devolve o horário. PostgreSQL real.

type Oferta = { inicio: Date; hora: string };

describe('agendamentos: consulta × criação (coerência, PostgreSQL real)', () => {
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

  async function servico(
    barbearia: string,
    categoria: string,
    dados: { duracao?: number; adicional?: number; intervalo?: number } = {},
  ): Promise<string> {
    serie += 1;
    return criarServico(ambiente.poolAdmin, barbearia, categoria, {
      nome: `Coerencia ${serie}`,
      ...dados,
    });
  }

  async function profissional(
    barbearia: string,
    servicos: string[],
    jornada: [number, number] = [540, 1080],
  ): Promise<string> {
    const id = await criarProfissional(
      ambiente.poolAdmin,
      barbearia,
      `Prof ${randomUUID().slice(0, 8)}`,
      null,
      true,
    );
    await jornadaCompleta(ambiente.poolAdmin, barbearia, id, jornada[0], jornada[1]);
    for (const s of servicos) await executarServico(ambiente.poolAdmin, barbearia, id, s);
    return id;
  }

  /** Intervalo recorrente (almoço) em todos os dias da semana. */
  async function almoco(barbearia: string, prof: string, de: number, ate: number): Promise<void> {
    for (let dia = 0; dia <= 6; dia++) {
      await ambiente.poolAdmin.query(
        `insert into jornada_intervalo (tenant_id, profissional_id, criado_em, dia_semana, inicio_minuto, fim_minuto)
         values ($1, $2, now(), $3, $4, $5)`,
        [barbearia, prof, dia, de, ate],
      );
    }
  }

  async function bloquear(
    barbearia: string,
    prof: string,
    data: string,
    de: number,
    ate: number,
  ): Promise<void> {
    await ambiente.poolAdmin.query(
      `insert into bloqueio (tenant_id, profissional_id, criado_em, data, inicio_minuto, fim_minuto, atualizado_em)
       values ($1, $2, now(), $3, $4, $5, now())`,
      [barbearia, prof, data, de, ate],
    );
  }

  function ocupar(barbearia: string, prof: string, inicio: string, fim: string): Promise<string> {
    return semearAgendamento(ambiente.poolAdmin, {
      barbearia,
      cliente: barbearia === BARBEARIA_A ? c.clienteA : c.clienteB,
      profissional: prof,
      inicio: new Date(inicio),
      fim: new Date(fim),
      status: 'agendado',
    });
  }

  function consultar(
    barbearia: string,
    filtro: { data: string; servicoIds: string[]; profissionalId: string },
    papel: Papel = 'administrador',
    conta = c.contaAdmin,
  ) {
    return m.horarios.executar({
      barbeariaId: barbearia,
      contaId: conta,
      papel,
      filtro,
    });
  }

  function criar(
    barbearia: string,
    inicio: Date,
    prof: string,
    servicoIds: string[],
    papel: Papel = 'administrador',
    conta = c.contaAdmin,
    cliente = barbearia === BARBEARIA_A ? c.clienteA : c.clienteB,
  ) {
    return m.criar.executar({
      barbeariaId: barbearia,
      contaId: conta,
      papel,
      entrada: pedido({
        clienteId: papel === 'cliente' ? undefined : cliente,
        profissionalId: prof,
        servicoIds,
        inicio: inicio.toISOString(),
      }),
    });
  }

  function cancelarComoAdmin(barbearia: string, id: string) {
    return m.cancelar.executar({
      barbeariaId: barbearia,
      contaId: barbearia === BARBEARIA_A ? c.contaAdmin : c.contaAdminB,
      papel: 'administrador',
      id,
      motivo: null,
    });
  }

  /**
   * Para cada início oferecido: a criação o aceita (201) e o cancelamento o libera. Ao final, a
   * consulta volta a ser a mesma, o que prova que o cancelamento devolveu exatamente o horário.
   */
  async function todoOfertadoEAceito(
    barbearia: string,
    filtro: { data: string; servicoIds: string[]; profissionalId: string },
    papel: Papel = 'administrador',
    conta = c.contaAdmin,
  ): Promise<{ oferecidos: number; criadosPor: Set<string> }> {
    const antes = await consultar(barbearia, filtro, papel, conta);
    const oferecidos: Oferta[] = antes.inicios;
    expect(oferecidos.length).toBeGreaterThan(0);
    const criadosPor = new Set<string>();
    for (const { inicio } of oferecidos) {
      const criado = await criar(
        barbearia,
        inicio,
        filtro.profissionalId,
        filtro.servicoIds,
        papel,
        conta,
      );
      criadosPor.add(criado.profissional.id);
      await cancelarComoAdmin(barbearia, criado.id);
    }
    const depois = await consultar(barbearia, filtro, papel, conta);
    expect(depois.inicios.map((i) => i.hora)).toEqual(antes.inicios.map((i) => i.hora));
    return { oferecidos: oferecidos.length, criadosPor };
  }

  it('um profissional, dois serviços, intervalo 30, almoço, bloqueio e agendamento: cada oferta é aceita', async () => {
    const dia = '2026-12-28';
    const s1 = await servico(BARBEARIA_A, c.categoriaA, {
      duracao: 30,
      adicional: 10,
      intervalo: 30,
    });
    const s2 = await servico(BARBEARIA_A, c.categoriaA, { duracao: 20, intervalo: 15 });
    const prof = await profissional(BARBEARIA_A, [s1, s2]);
    await almoco(BARBEARIA_A, prof, 720, 780);
    await bloquear(BARBEARIA_A, prof, dia, 910, 940);
    await ocupar(BARBEARIA_A, prof, `${dia}T13:00:00-03:00`, `${dia}T13:30:00-03:00`);
    const filtro = { data: dia, servicoIds: [s1, s2], profissionalId: prof };

    const { oferecidos } = await todoOfertadoEAceito(BARBEARIA_A, filtro);
    // 09:00–11:00 (5), 13:30–14:00 (2, o agendamento é 13:00–13:30 e o bloqueio 15:10–15:40 corta
    // 14:30), 16:00–17:00 (3; 15:30 não está na grade e 15:40 não é início de grade).
    expect(oferecidos).toBe(10);

    // O que não é oferecido também é recusado: um início sobre o agendamento ocupado.
    const sobre = await capturarErro(
      criar(BARBEARIA_A, new Date(`${dia}T13:10:00-03:00`), prof, [s1, s2]),
    );
    expect(sobre).toBeInstanceOf(ConflitoDeHorarioError);
  });

  it('"qualquer" com três profissionais (um sem um dos serviços): cada oferta é aceita e nunca vai ao que não executa', async () => {
    const dia = '2026-12-29';
    const s1 = await servico(BARBEARIA_A, c.categoriaA, { duracao: 45, intervalo: 30 });
    const s2 = await servico(BARBEARIA_A, c.categoriaA, {
      duracao: 15,
      adicional: 5,
      intervalo: 60,
    });
    const p1 = await profissional(BARBEARIA_A, [s1, s2]);
    const p2 = await profissional(BARBEARIA_A, [s1, s2]);
    const p3 = await profissional(BARBEARIA_A, [s1]);
    await ocupar(BARBEARIA_A, p1, `${dia}T11:00:00-03:00`, `${dia}T11:30:00-03:00`);
    await ocupar(BARBEARIA_A, p1, `${dia}T14:00:00-03:00`, `${dia}T14:30:00-03:00`);
    const filtro = { data: dia, servicoIds: [s1, s2], profissionalId: 'qualquer' };

    const { oferecidos, criadosPor } = await todoOfertadoEAceito(BARBEARIA_A, filtro);
    expect(oferecidos).toBeGreaterThan(5);
    expect(criadosPor.has(p3)).toBe(false);
    expect([...criadosPor].every((id) => id === p1 || id === p2)).toBe(true);
  });

  it('cliente perto da meia-noite (23:50 em São Paulo): limites de 1 h e 7 dias, inclusos', async () => {
    m.relogio.definir(new Date('2026-12-23T02:50:00.000Z')); // 2026-12-22 23:50, São Paulo
    const s = await servico(BARBEARIA_A, c.categoriaA, { duracao: 10, intervalo: 10 });
    const prof = await profissional(BARBEARIA_A, [s], [0, 1440]);
    const filtro = (data: string) => ({ data, servicoIds: [s], profissionalId: prof });
    const cliente = { papel: 'cliente' as const, conta: c.contaClienteA };

    // Hoje: nada, porque só sai início depois de agora e a 1 h de antecedência.
    expect(
      (await consultar(BARBEARIA_A, filtro('2026-12-22'), cliente.papel, cliente.conta)).inicios,
    ).toEqual([]);
    // Amanhã começa às 00:50, exatamente 1 h depois.
    const amanha = await consultar(BARBEARIA_A, filtro('2026-12-23'), cliente.papel, cliente.conta);
    expect(amanha.inicios[0]?.hora).toBe('00:50');
    // No oitavo dia, o último início é 23:50: exatamente 7 dias depois de agora.
    const limite = await consultar(BARBEARIA_A, filtro('2026-12-29'), cliente.papel, cliente.conta);
    expect(limite.inicios.at(-1)?.hora).toBe('23:50');
    // Depois do limite, 422 na consulta e na criação (23:51 do oitavo dia).
    expect(
      await capturarErro(
        consultar(BARBEARIA_A, filtro('2026-12-30'), cliente.papel, cliente.conta),
      ),
    ).toBeInstanceOf(RegraVioladaError);
    expect(
      await capturarErro(
        criar(
          BARBEARIA_A,
          new Date('2026-12-30T02:51:00.000Z'),
          prof,
          [s],
          'cliente',
          cliente.conta,
        ),
      ),
    ).toBeInstanceOf(RegraVioladaError);

    // As pontas aceitas: 00:50 de amanhã e 23:50 do oitavo dia.
    for (const inicio of [amanha.inicios[0]!.inicio, limite.inicios.at(-1)!.inicio]) {
      const criado = await criar(BARBEARIA_A, inicio, prof, [s], 'cliente', cliente.conta);
      expect(criado.id).toBeTypeOf('string');
      await cancelarComoAdmin(BARBEARIA_A, criado.id);
    }
    // Um minuto antes da 1 h: 422 para o cliente.
    expect(
      await capturarErro(
        criar(
          BARBEARIA_A,
          new Date('2026-12-23T03:49:00.000Z'),
          prof,
          [s],
          'cliente',
          cliente.conta,
        ),
      ),
    ).toBeInstanceOf(RegraVioladaError);
  });

  it('horário de verão em New York (barbearia B): cada início oferecido é aceito nos dois saltos', async () => {
    const dia = '2027-03-14';
    const s = await servico(BARBEARIA_B, c.categoriaB, { duracao: 30, intervalo: 30 });
    const prof = await profissional(BARBEARIA_B, [s], [0, 1440]);
    const filtro = { data: dia, servicoIds: [s], profissionalId: prof };

    const antes = await consultar(BARBEARIA_B, filtro);
    const horas = antes.inicios.map((i) => i.hora);
    // 02:00 e 02:30 não existem nesse dia: o relógio pula de 01:59 para 03:00.
    expect(horas).not.toContain('02:00');
    expect(horas).not.toContain('02:30');
    expect(horas).toContain('01:30');
    expect(horas).toContain('03:00');
    expect(horas).toHaveLength(46);
    expect(antes.inicios.find((i) => i.hora === '03:00')?.inicio.toISOString()).toBe(
      '2027-03-14T07:00:00.000Z',
    );
    expect(
      await todoOfertadoEAceito(BARBEARIA_B, filtro, 'administrador', c.contaAdminB),
    ).toMatchObject({
      oferecidos: 46,
    });
  });

  it('horário de verão em New York: a hora repetida de 07/11/2027 aparece uma vez, na primeira ocorrência', async () => {
    const dia = '2027-11-07';
    const s = await servico(BARBEARIA_B, c.categoriaB, { duracao: 30, intervalo: 30 });
    const prof = await profissional(BARBEARIA_B, [s], [0, 1440]);
    const antes = await consultar(BARBEARIA_B, {
      data: dia,
      servicoIds: [s],
      profissionalId: prof,
    });
    const horas = antes.inicios.map((i) => i.hora);
    expect(horas.filter((h) => h === '01:00')).toHaveLength(1);
    expect(horas.filter((h) => h === '01:30')).toHaveLength(1);
    expect(new Set(horas).size).toBe(horas.length);
    expect(antes.inicios.find((i) => i.hora === '01:00')?.inicio.toISOString()).toBe(
      '2027-11-07T05:00:00.000Z',
    );
    expect(antes.inicios.find((i) => i.hora === '01:30')?.inicio.toISOString()).toBe(
      '2027-11-07T05:30:00.000Z',
    );
    expect(horas).toHaveLength(48);
  });
});
