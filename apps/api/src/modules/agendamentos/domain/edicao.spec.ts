import { describe, expect, it } from 'vitest';
import {
  compararEdicao,
  conferirEditavel,
  exigencias,
  lerEdicao,
  type AgendamentoEditavel,
} from './edicao.js';
import { DadosAgendamentoInvalidosError, RegraVioladaError } from './erros.js';

// Dados FICTÍCIOS.
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const S1 = '33333333-3333-4333-8333-333333333333';
const S2 = '44444444-4444-4444-8444-444444444444';
const S3 = '55555555-5555-4555-8555-555555555555';
const INICIO = new Date('2027-01-11T13:00:00.000Z');

const item = (servicoId: string) => ({
  servicoId,
  nome: 'Serviço fictício',
  precoCentavos: 1000,
  duracaoMinutos: 30,
  tempoAdicionalMinutos: 0,
});

const atual: AgendamentoEditavel = {
  profissionalId: P1,
  inicio: INICIO,
  observacoes: null,
  itens: [item(S1), item(S2)],
};

const vazia = {
  profissionalId: undefined,
  servicoIds: undefined,
  inicio: undefined,
  observacoes: undefined,
};

describe('leitura da edição', () => {
  it('só o enviado vira mudança; observações vazias apagam o texto', () => {
    expect(lerEdicao(vazia)).toEqual({});
    expect(lerEdicao({ ...vazia, observacoes: '  ' })).toEqual({ observacoes: null });
    expect(lerEdicao({ ...vazia, observacoes: null })).toEqual({ observacoes: null });
  });

  it('recusa "qualquer" e junta todos os campos malformados num só 400', () => {
    const erro = capturar(() =>
      lerEdicao({ profissionalId: 'qualquer', servicoIds: [], inicio: 'ontem', observacoes: 1 }),
    );
    expect(erro).toBeInstanceOf(DadosAgendamentoInvalidosError);
    expect((erro as DadosAgendamentoInvalidosError).erros.map((e) => e.campo)).toEqual([
      'profissionalId',
      'servicoIds',
      'inicio',
      'observacoes',
    ]);
  });

  it('observações com mais de 300 caracteres é 422', () => {
    expect(() => lerEdicao({ ...vazia, observacoes: 'a'.repeat(301) })).toThrow(RegraVioladaError);
  });
});

describe('o que pode ser editado', () => {
  const antes = new Date(INICIO.getTime() - 1);

  it.each(['agendado', 'confirmado'] as const)('%s, antes do início', (status) => {
    expect(() => conferirEditavel(status, INICIO, antes)).not.toThrow();
  });

  it.each(['em_atendimento', 'concluido', 'cancelado', 'cliente_ausente'] as const)(
    '%s não',
    (status) => {
      expect(() => conferirEditavel(status, INICIO, antes)).toThrow(RegraVioladaError);
    },
  );

  it('no instante do início já não', () => {
    expect(() => conferirEditavel('agendado', INICIO, INICIO)).toThrow(RegraVioladaError);
  });
});

describe('comparação com o que está salvo', () => {
  it('os mesmos valores, em outra ordem, não são mudança', () => {
    const c = compararEdicao(atual, { profissionalId: P1, inicio: INICIO, servicoIds: [S2, S1] });
    expect(c.campos).toEqual([]);
  });

  it('mantido conserva a cópia, removido sai e novo é o único a buscar', () => {
    const c = compararEdicao(atual, { servicoIds: [S2, S3] });
    expect(c.mantidos).toEqual([item(S2)]);
    expect(c.removidos).toEqual([S1]);
    expect(c.novos).toEqual([S3]);
    expect(c.campos).toEqual(['servicos']);
    expect(c.profissionalId).toBe(P1);
    expect(c.inicio).toEqual(INICIO);
  });

  it('nomeia só os campos que mudaram', () => {
    const c = compararEdicao(atual, {
      profissionalId: P2,
      inicio: new Date(INICIO.getTime() + 60_000),
      observacoes: 'texto',
    });
    expect(c.campos).toEqual(['profissionalId', 'inicio', 'observacoes']);
    expect(c.mudouProfissional).toBe(true);
    expect(c.mudouHorario).toBe(true);
  });
});

describe('o que revalidar em cada mudança', () => {
  const nada = { mudouProfissional: false, mudouHorario: false, fimAumentou: false };
  const todos = [S1, S3];
  const base = { ...nada, novos: [] as string[], todos };

  it('só observações: nada', () => {
    expect(exigencias(base)).toEqual({
      profissionalAtivo: false,
      executar: [],
      jornada: false,
      inicioNoFuturo: false,
    });
  });

  it('serviço novo com o mesmo fim: só a execução dos novos', () => {
    expect(exigencias({ ...base, novos: [S3] })).toMatchObject({
      profissionalAtivo: false,
      executar: [S3],
      jornada: false,
    });
  });

  it('outro profissional: ativo, executa todos e jornada', () => {
    expect(exigencias({ ...base, mudouProfissional: true })).toEqual({
      profissionalAtivo: true,
      executar: todos,
      jornada: true,
      inicioNoFuturo: false,
    });
  });

  it('outro início: ativo, jornada e futuro', () => {
    expect(exigencias({ ...base, mudouHorario: true })).toEqual({
      profissionalAtivo: true,
      executar: [],
      jornada: true,
      inicioNoFuturo: true,
    });
  });

  it('fim maior com o mesmo início: ativo e jornada', () => {
    expect(exigencias({ ...base, fimAumentou: true })).toMatchObject({
      profissionalAtivo: true,
      jornada: true,
      inicioNoFuturo: false,
    });
  });
});

function capturar(fn: () => unknown): unknown {
  try {
    fn();
  } catch (erro) {
    return erro;
  }
  throw new Error('esperava falha');
}
