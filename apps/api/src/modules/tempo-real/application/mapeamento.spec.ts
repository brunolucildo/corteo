import { describe, expect, it } from 'vitest';
import type {
  AgendamentoAlterado,
  AgendamentoCancelado,
  AgendamentoCriado,
  AgendamentoStatusAlterado,
  DadosDeEventoDeAgendamento,
  DisponibilidadeDoProfissionalAlterada,
} from '../../../shared/eventos.js';
import { mapear } from './mapeamento.js';

// Dados FICTÍCIOS.
const FUSO = 'America/Sao_Paulo';
const AGORA = new Date('2027-01-05T12:00:00.000Z');

const dados: DadosDeEventoDeAgendamento = {
  tenantId: 'BARBEARIA-A',
  agendamentoId: 'ag-1',
  clienteId: 'c-1',
  profissionalId: 'p-1',
  inicio: '2027-01-11T13:00:00.000Z',
  fim: '2027-01-11T13:30:00.000Z',
  atorContaId: 'conta-admin',
  atorPapel: 'administrador',
};

const CHAVES_DE_AGENDAMENTO = [
  'agendamentoId',
  'dataFim',
  'dataInicio',
  'id',
  'instante',
  'profissionalId',
  'tipo',
];
const CHAVES_DE_DISPONIBILIDADE = [
  'dataFim',
  'dataInicio',
  'id',
  'instante',
  'profissionalId',
  'tipo',
];

function mapearCom(evento: Parameters<typeof mapear>[0]) {
  let n = 0;
  return mapear(evento, FUSO, AGORA, () => `id-${++n}`);
}

describe('mapeamento dos eventos de domínio para o tempo real', () => {
  it.each<[AgendamentoCriado | AgendamentoCancelado, string]>([
    [{ nome: 'AgendamentoCriado', ...dados }, 'agendamento.criado'],
    [{ nome: 'AgendamentoCancelado', ...dados }, 'agendamento.cancelado'],
  ])('$1: agendamento aos donos e disponibilidade a todos', (evento, tipo) => {
    const [agendamento, disponibilidade, ...resto] = mapearCom(evento);
    expect(resto).toEqual([]);
    expect(agendamento!.destino).toEqual({
      tipo: 'agendamento',
      barbeariaId: 'barbearia-a',
      profissionalIds: ['p-1'],
      clienteId: 'c-1',
    });
    expect(agendamento!.evento).toEqual({
      id: 'id-1',
      tipo,
      instante: AGORA.toISOString(),
      agendamentoId: 'ag-1',
      profissionalId: 'p-1',
      dataInicio: '2027-01-11',
      dataFim: '2027-01-11',
    });
    expect(disponibilidade!.destino).toEqual({ tipo: 'barbearia', barbeariaId: 'barbearia-a' });
    expect(disponibilidade!.evento).toEqual({
      id: 'id-2',
      tipo: 'disponibilidade.alterada',
      instante: AGORA.toISOString(),
      profissionalId: 'p-1',
      dataInicio: '2027-01-11',
      dataFim: '2027-01-11',
    });
  });

  it('só leva as chaves do contrato: nunca cliente nem ator', () => {
    const [agendamento, disponibilidade] = mapearCom({ nome: 'AgendamentoCriado', ...dados });
    expect(Object.keys(agendamento!.evento).sort()).toEqual(CHAVES_DE_AGENDAMENTO);
    expect(Object.keys(disponibilidade!.evento).sort()).toEqual(CHAVES_DE_DISPONIBILIDADE);
  });

  it('cruzando a meia-noite local, cobre os dois dias', () => {
    const [envio] = mapearCom({
      nome: 'AgendamentoCriado',
      ...dados,
      inicio: '2027-01-12T02:30:00.000Z',
      fim: '2027-01-12T03:30:00.000Z',
    });
    expect(envio!.evento).toMatchObject({ dataInicio: '2027-01-11', dataFim: '2027-01-12' });
  });

  it('terminando exatamente à meia-noite local, não avança o dia', () => {
    const [envio] = mapearCom({
      nome: 'AgendamentoCriado',
      ...dados,
      inicio: '2027-01-12T02:30:00.000Z',
      fim: '2027-01-12T03:00:00.000Z',
    });
    expect(envio!.evento).toMatchObject({ dataInicio: '2027-01-11', dataFim: '2027-01-11' });
  });

  it('troca de profissional avisa os dois, com a data antiga', () => {
    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...dados,
      mudouHorario: true,
      mudouProfissional: true,
      anterior: {
        profissionalId: 'p-0',
        inicio: '2027-01-08T13:00:00.000Z',
        fim: '2027-01-08T13:30:00.000Z',
      },
    };
    const envios = mapearCom(evento);
    expect(envios.map((e) => e.evento.tipo)).toEqual([
      'agendamento.alterado',
      'disponibilidade.alterada',
      'disponibilidade.alterada',
    ]);
    expect(envios[0]!.destino).toMatchObject({ profissionalIds: ['p-1', 'p-0'] });
    expect(envios[1]!.evento).toMatchObject({ profissionalId: 'p-1', dataInicio: '2027-01-11' });
    expect(envios[2]!.evento).toMatchObject({ profissionalId: 'p-0', dataInicio: '2027-01-08' });
  });

  it('editar só observações não emite disponibilidade.alterada (só o agendamento)', () => {
    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...dados,
      mudouHorario: false,
      mudouProfissional: false,
      anterior: {
        profissionalId: 'p-1',
        inicio: dados.inicio,
        fim: dados.fim,
      },
    };
    expect(mapearCom(evento).map((e) => e.evento.tipo)).toEqual(['agendamento.alterado']);
  });

  it('mudar só o fim (serviços) libera o trecho: emite disponibilidade.alterada', () => {
    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...dados,
      mudouHorario: false,
      mudouProfissional: false,
      anterior: {
        profissionalId: 'p-1',
        inicio: dados.inicio,
        fim: '2027-01-11T15:00:00.000Z',
      },
    };
    expect(mapearCom(evento).map((e) => e.evento.tipo)).toEqual([
      'agendamento.alterado',
      'disponibilidade.alterada',
    ]);
  });

  it('remarcar no mesmo dia e com o mesmo profissional não avisa a data antiga', () => {
    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...dados,
      mudouHorario: true,
      mudouProfissional: true,
      anterior: {
        profissionalId: 'p-1',
        inicio: '2027-01-11T15:00:00.000Z',
        fim: '2027-01-11T15:30:00.000Z',
      },
    };
    const envios = mapearCom(evento);
    expect(envios.map((e) => e.evento.tipo)).toEqual([
      'agendamento.alterado',
      'disponibilidade.alterada',
    ]);
    expect(envios[1]!.evento).toMatchObject({ profissionalId: 'p-1', dataInicio: '2027-01-11' });
  });

  it('mudar de profissional no mesmo dia avisa os dois, sem repetir a data', () => {
    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...dados,
      mudouHorario: true,
      mudouProfissional: true,
      anterior: {
        profissionalId: 'p-0',
        inicio: '2027-01-11T15:00:00.000Z',
        fim: '2027-01-11T15:30:00.000Z',
      },
    };
    const envios = mapearCom(evento);
    expect(envios.map((e) => e.evento)).toMatchObject([
      { tipo: 'agendamento.alterado', profissionalId: 'p-1' },
      { tipo: 'disponibilidade.alterada', profissionalId: 'p-1', dataInicio: '2027-01-11' },
      { tipo: 'disponibilidade.alterada', profissionalId: 'p-0', dataInicio: '2027-01-11' },
    ]);
  });

  it('editar sem mudar horário, fim nem profissional não avisa disponibilidade', () => {
    const evento: AgendamentoAlterado = {
      nome: 'AgendamentoAlterado',
      ...dados,
      mudouHorario: false,
      mudouProfissional: false,
      anterior: { profissionalId: 'p-1', inicio: dados.inicio, fim: dados.fim },
    };
    expect(mapearCom(evento).map((e) => e.evento.tipo)).toEqual(['agendamento.alterado']);
  });

  it.each([
    [false, ['agendamento.status_alterado']],
    [true, ['agendamento.status_alterado', 'disponibilidade.alterada']],
  ])('mudança de status (liberou horário: %s)', (liberouHorario, tipos) => {
    const evento: AgendamentoStatusAlterado = {
      nome: 'AgendamentoStatusAlterado',
      ...dados,
      liberouHorario,
    };
    expect(mapearCom(evento).map((e) => e.evento.tipo)).toEqual(tipos);
  });

  it('regra do profissional vira só disponibilidade, sem data quando é da jornada', () => {
    const evento: DisponibilidadeDoProfissionalAlterada = {
      nome: 'DisponibilidadeDoProfissionalAlterada',
      tenantId: 'barbearia-a',
      profissionalId: 'p-1',
      dataInicio: null,
      dataFim: null,
    };
    const [envio, ...resto] = mapearCom(evento);
    expect(resto).toEqual([]);
    expect(envio!.destino).toEqual({ tipo: 'barbearia', barbeariaId: 'barbearia-a' });
    expect(Object.keys(envio!.evento).sort()).toEqual(CHAVES_DE_DISPONIBILIDADE);
    expect(envio!.evento).toMatchObject({ dataInicio: null, dataFim: null });
  });
});
