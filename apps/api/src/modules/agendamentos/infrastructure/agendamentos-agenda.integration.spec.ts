import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BARBEARIA_A,
  BARBEARIA_B,
  criarProfissional,
  jornadaCompleta,
  montar,
  prepararCenario,
  semearAgendamento,
  type Cenario,
  type Montagem,
} from '../../../../test/agendamentos-integracao.js';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { ConsultarAgenda, ContarAgendamentosPorDia } from '../application/consultar-agenda.js';

// Dados FICTÍCIOS. Agenda e contagem do administrador (spec 0014, R1 a R3) em PostgreSQL real.
// Barbearia B é Nova York (horário de verão em 2027-03-14); a A é São Paulo.

describe('agenda e contagem do administrador (PostgreSQL real, spec 0014)', () => {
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

  const agenda = () => m.modulo.get(ConsultarAgenda, { strict: false });
  const contagem = () => m.modulo.get(ContarAgendamentosPorDia, { strict: false });

  async function profissionalEm(barbeariaId: string, nome: string, ativo = true): Promise<string> {
    const id = await criarProfissional(ambiente.poolAdmin, barbeariaId, nome, null, ativo);
    await jornadaCompleta(ambiente.poolAdmin, barbeariaId, id);
    return id;
  }

  it('contagem por dia local em horário de verão: 23:30 de 14/03 conta em 14, não em 15', async () => {
    const prof = await profissionalEm(BARBEARIA_B, 'Contagem NY');
    const base = { barbearia: BARBEARIA_B, cliente: c.clienteB, profissional: prof };
    // 14/03 00:30 (-05:00) = 05:30Z; 14/03 23:30 (-04:00) = 15/03 03:30Z.
    await semearAgendamento(ambiente.poolAdmin, {
      ...base,
      inicio: new Date('2027-03-14T05:30:00.000Z'),
      fim: new Date('2027-03-14T06:00:00.000Z'),
      status: 'agendado',
    });
    await semearAgendamento(ambiente.poolAdmin, {
      ...base,
      inicio: new Date('2027-03-15T03:30:00.000Z'),
      fim: new Date('2027-03-15T04:00:00.000Z'),
      status: 'confirmado',
    });
    await semearAgendamento(ambiente.poolAdmin, {
      ...base,
      inicio: new Date('2027-03-14T16:00:00.000Z'),
      fim: new Date('2027-03-14T16:30:00.000Z'),
      status: 'cancelado',
    });

    const todos = await contagem().executar(BARBEARIA_B, {
      mes: '2027-03',
      profissionalId: prof,
    });
    expect(todos.fuso).toBe('America/New_York');
    expect(todos.dias.find((d) => d.data === '2027-03-14')?.total).toBe(2);
    expect(todos.dias.find((d) => d.data === '2027-03-15')?.total).toBe(0);
    // Cancelado não conta sem filtro de status; com o filtro, conta.
    const cancelados = await contagem().executar(BARBEARIA_B, {
      mes: '2027-03',
      profissionalId: prof,
      status: ['cancelado'],
    });
    expect(cancelados.dias.find((d) => d.data === '2027-03-14')?.total).toBe(1);
  });

  it('visão do dia em horário de verão: traz os do dia local, com o cancelado marcado como cancelado', async () => {
    const prof = await profissionalEm(BARBEARIA_B, 'Visao NY');
    const base = { barbearia: BARBEARIA_B, cliente: c.clienteB, profissional: prof };
    const cedo = await semearAgendamento(ambiente.poolAdmin, {
      ...base,
      inicio: new Date('2027-03-14T05:30:00.000Z'),
      fim: new Date('2027-03-14T06:00:00.000Z'),
      status: 'agendado',
    });
    const tarde = await semearAgendamento(ambiente.poolAdmin, {
      ...base,
      inicio: new Date('2027-03-15T03:30:00.000Z'),
      fim: new Date('2027-03-15T04:00:00.000Z'),
      status: 'agendado',
    });
    const cancelado = await semearAgendamento(ambiente.poolAdmin, {
      ...base,
      inicio: new Date('2027-03-14T16:00:00.000Z'),
      fim: new Date('2027-03-14T16:30:00.000Z'),
      status: 'cancelado',
    });

    const dia = await agenda().executar(BARBEARIA_B, {
      visao: 'dia',
      data: '2027-03-14',
      profissionalId: prof,
    });
    const ids = dia.agendamentos.map((a) => a.id);
    expect(ids).toContain(cedo);
    expect(ids).toContain(tarde);
    // A rota devolve todos os status; a web oculta cancelados (P1). O cancelado vem marcado.
    expect(ids).toHaveLength(3);
    expect(dia.agendamentos.find((a) => a.id === cancelado)?.status).toBe('cancelado');
  });

  it('profissional inativo com agendamento no período aparece na agenda, marcado como inativo', async () => {
    const ativo = await profissionalEm(BARBEARIA_A, 'Ativo agenda');
    const inativo = await profissionalEm(BARBEARIA_A, 'Inativo agenda', false);
    await semearAgendamento(ambiente.poolAdmin, {
      barbearia: BARBEARIA_A,
      cliente: c.clienteA,
      profissional: inativo,
      inicio: new Date('2027-01-18T13:00:00.000Z'),
      fim: new Date('2027-01-18T13:30:00.000Z'),
      status: 'agendado',
    });
    const dia = await agenda().executar(BARBEARIA_A, { visao: 'dia', data: '2027-01-18' });
    const porId = new Map(dia.profissionais.map((p) => [p.id, p]));
    expect(porId.get(inativo)?.ativo).toBe(false);
    expect(porId.has(ativo)).toBe(true);
    expect(porId.get(ativo)?.ativo).toBe(true);
  });
});
