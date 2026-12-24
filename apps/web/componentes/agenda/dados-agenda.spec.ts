import type { Agendamento } from '@corteo/cliente-api';
import { describe, expect, it } from 'vitest';
import {
  afeta,
  classificar,
  comRaias,
  errosDoAgendamento,
  horarioAoTrocarDeProfissional,
  horarioDescartado,
  profissionalDoBloqueio,
  HORARIO_INDISPONIVEL,
  lerEstadoDaUrl,
  limitesDaGrade,
  local,
  mudancaDaEdicao,
  mudarPeriodo,
  subtrair,
  trechosDoDia,
  urlDaAgenda,
} from './dados-agenda';

const ID = '11111111-1111-4111-8111-111111111111';
const SEM_FILTRO = { servicoId: '', status: '' } as const;

function agendamento(
  inicio: string,
  fim: string,
  status: Agendamento['status'] = 'agendado',
): Agendamento {
  return {
    id: ID,
    inicio,
    fim,
    status,
    origem: 'administrador',
    cliente: { nome: 'Cliente Fictício' },
    profissional: { id: 'p1', nome: 'Profissional Fictício' },
    itens: [
      {
        servicoId: 's1',
        nome: 'Corte',
        precoCentavos: 100,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 0,
      },
    ],
    criadoEm: inicio,
    atualizadoEm: inicio,
  };
}

describe('fuso da barbearia', () => {
  it('converte o instante para o dia e a hora locais', () => {
    expect(local('2027-01-11T02:30:00Z', 'America/Sao_Paulo')).toEqual({
      data: '2027-01-10',
      hora: '23:30',
      minutos: 1410,
    });
    expect(local('2027-01-11T02:30:00Z', 'UTC').data).toBe('2027-01-11');
  });

  it('respeita o horário de verão', () => {
    expect(local('2027-07-01T12:00:00Z', 'Europe/Lisbon').hora).toBe('13:00');
    expect(local('2027-01-01T12:00:00Z', 'Europe/Lisbon').hora).toBe('12:00');
  });
});

describe('URL', () => {
  it('ignora valores inválidos e só escreve o que difere do padrão', () => {
    const parametros = new URLSearchParams(
      `visao=ano&data=2027-02-30&profissionalId=x&status=y&agendamento=${ID}&busca=Nome`,
    );
    expect(lerEstadoDaUrl(parametros)).toEqual({
      visao: 'dia',
      data: null,
      profissionalId: '',
      servicoId: '',
      status: '',
      agendamento: ID,
    });
    expect(urlDaAgenda({ visao: 'dia' })).toBe('/area/agenda');
    expect(urlDaAgenda({ visao: 'semana', data: '2027-01-10' })).toBe(
      '/area/agenda?visao=semana&data=2027-01-10',
    );
  });

  it('avança dia, semana e mês', () => {
    expect(mudarPeriodo('2027-01-31', 'dia', 1)).toBe('2027-02-01');
    expect(mudarPeriodo('2027-01-31', 'semana', -1)).toBe('2027-01-24');
    expect(mudarPeriodo('2027-01-31', 'mes', 1)).toBe('2027-02-01');
    expect(mudarPeriodo('2027-01-15', 'mes', -1)).toBe('2026-12-01');
  });
});

describe('linha do tempo', () => {
  const corte = agendamento('2027-01-11T10:00:00Z', '2027-01-11T10:30:00Z');

  it('o que está fora do filtro ocupa sem dados; cancelado só aparece se pedido', () => {
    expect(classificar(corte, SEM_FILTRO)).toBe('agendamento');
    expect(classificar(corte, { servicoId: 'outro', status: '' })).toBe('ocupado');
    expect(classificar(corte, { servicoId: '', status: 'confirmado' })).toBe('ocupado');
    const cancelado = { ...corte, status: 'cancelado' as const };
    expect(classificar(cancelado, SEM_FILTRO)).toBeNull();
    expect(classificar(cancelado, { servicoId: '', status: 'cancelado' })).toBe('agendamento');
  });

  it('livre desconta indisponíveis e agendamentos, inclusive os filtrados', () => {
    const dia = {
      data: '2027-01-11',
      faixas: [{ inicio: '09:00', fim: '12:00' }],
      indisponiveis: [{ tipo: 'bloqueio' as const, inicio: '11:00', fim: '11:30' }],
    };
    const trechos = trechosDoDia(dia, [corte], 'UTC', { servicoId: 'outro', status: '' });
    expect(trechos.map((t) => [t.tipo, t.inicio, t.fim])).toEqual([
      ['livre', 540, 600],
      ['ocupado', 600, 630],
      ['livre', 630, 660],
      ['indisponivel', 660, 690],
      ['livre', 690, 720],
    ]);
  });

  it('subtrai intervalos sobrepostos', () => {
    expect(
      subtrair(
        [{ inicio: 0, fim: 100 }],
        [
          { inicio: 10, fim: 30 },
          { inicio: 20, fim: 40 },
          { inicio: 90, fim: 200 },
        ],
      ),
    ).toEqual([
      { inicio: 0, fim: 10 },
      { inicio: 40, fim: 90 },
    ]);
  });

  it('separa em raias o que se sobrepõe e calcula os limites em horas cheias', () => {
    const raias = comRaias([
      { inicio: 600, fim: 660 },
      { inicio: 630, fim: 690 },
      { inicio: 700, fim: 730 },
    ]);
    expect(raias.map((r) => [r.raia, r.raias])).toEqual([
      [0, 2],
      [1, 2],
      [0, 1],
    ]);
    expect(limitesDaGrade(raias)).toEqual({ inicio: 600, fim: 780 });
    expect(limitesDaGrade([])).toEqual({ inicio: 480, fim: 1080 });
  });
});

describe('ao vivo', () => {
  const recorte = { de: '2027-01-10', ate: '2027-01-16', profissionalId: 'p1' };
  const evento = {
    id: '1',
    instante: '2027-01-01T00:00:00Z',
    tipo: 'disponibilidade.alterada' as const,
    profissionalId: 'p1',
    dataInicio: '2027-01-16',
    dataFim: '2027-01-16',
  };

  it('filtra por profissional e data; datas nulas valem para qualquer uma', () => {
    expect(afeta(evento, recorte)).toBe(true);
    expect(afeta({ ...evento, profissionalId: 'p2' }, recorte)).toBe(false);
    expect(afeta({ ...evento, dataInicio: '2027-01-17', dataFim: '2027-01-17' }, recorte)).toBe(
      false,
    );
    expect(afeta({ ...evento, dataInicio: null, dataFim: null }, recorte)).toBe(true);
    expect(afeta({ id: '2', instante: evento.instante, tipo: 'conexao.aberta' }, recorte)).toBe(
      true,
    );
  });
});

describe('formulário', () => {
  const atual = {
    ...agendamento('2027-01-11T10:00:00.000Z', '2027-01-11T10:30:00.000Z'),
    observacoes: null,
  };
  const igual = { servicoIds: ['s1'], profissionalId: 'p1', inicio: null, observacoes: '' };

  it('envia só o que mudou', () => {
    expect(mudancaDaEdicao(atual, igual)).toEqual({});
    expect(mudancaDaEdicao(atual, { ...igual, inicio: '2027-01-11T10:00:00Z' })).toEqual({});
    expect(mudancaDaEdicao(atual, { ...igual, observacoes: ' nota ' })).toEqual({
      observacoes: 'nota',
    });
    expect(mudancaDaEdicao(atual, { ...igual, profissionalId: 'p2' })).toEqual({
      profissionalId: 'p2',
    });
  });

  it('conflito vira "Horário indisponível"; 422 vai para o campo', () => {
    expect(errosDoAgendamento({ tipo: 'conflito', erros: [] }).geral).toBe(HORARIO_INDISPONIVEL);
    expect(
      errosDoAgendamento({ tipo: 'validacao', erros: [{ campo: 'inicio', mensagem: 'm' }] }),
    ).toEqual({ campos: { inicio: 'm' }, geral: null });
    expect(
      errosDoAgendamento({ tipo: 'validacao', erros: [{ campo: 'status', mensagem: 's' }] }).geral,
    ).toBe('s');
  });
});

describe('horário na edição', () => {
  it('hora escolhida sobrevive à troca só para quem está livre nela', () => {
    expect(horarioAoTrocarDeProfissional('2027-01-11T14:00:00Z', 'p2', ['p2'])).toBe(
      '2027-01-11T14:00:00Z',
    );
    expect(horarioAoTrocarDeProfissional('2027-01-11T14:00:00Z', 'p3', ['p2'])).toBeNull();
    expect(horarioAoTrocarDeProfissional('', 'p3', [])).toBe('');
  });

  it('"manter" não é o mesmo que "não escolhido"', () => {
    expect(horarioDescartado('2027-01-11T14:00:00Z')).toBeNull();
    expect(horarioDescartado('')).toBe('');
    expect(horarioDescartado(null)).toBeNull();
  });
});

describe('bloqueio', () => {
  const lista = [
    { id: 'a', ativo: false },
    { id: 'b', ativo: true },
    { id: 'c', ativo: true },
  ];

  it('usa o filtro só se o profissional está ativo', () => {
    expect(profissionalDoBloqueio(lista, 'c')).toBe('c');
    expect(profissionalDoBloqueio(lista, 'a')).toBe('b');
    expect(profissionalDoBloqueio(lista, '')).toBe('b');
  });
});
