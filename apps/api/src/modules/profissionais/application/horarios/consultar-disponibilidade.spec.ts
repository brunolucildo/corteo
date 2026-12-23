import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../../test/relogio-fixo.js';
import { ConsultarFusoDaBarbearia } from '../../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { FusoDaBarbearia } from '../../../../nucleo/barbearia/application/portas.js';
import {
  ExecutorTransacional,
  type TransacaoBanco,
} from '../../../../shared/executor-transacional.js';
import {
  calcularDisponibilidadeConfigurada,
  type RegrasDeHorario,
  type TrechoDoDia,
} from '../../domain/horarios/disponibilidade.js';
import { ProfissionalNaoEncontradoError } from '../erros.js';
import { RepositorioProfissional } from '../portas.js';
import { ConsultarDisponibilidade } from './consultar-disponibilidade.js';
import { ExcecoesNoPeriodo, type ExcecoesDoPeriodo } from './portas-excecoes.js';
import { RepositorioJornada, type Jornada } from './portas.js';

// Dados FICTÍCIOS. Regras de horário sem banco: horário de verão (P10), "hoje" no fuso perto da meia-noite
// UTC, folga e ausência, e a matriz de combinações. As expectativas vêm das regras, não da implementação.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const PROFISSIONAL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DOMINGO = 0;
const TERCA = 2;

const nada = (): never => {
  throw new Error('nao_usado_neste_teste');
};

class ProfissionaisFalso extends RepositorioProfissional {
  constructor(private readonly ativo: boolean) {
    super();
  }
  async buscarPorId() {
    return {
      id: PROFISSIONAL,
      nomeExibicao: 'Ana Ficticia',
      ativo: this.ativo,
      contaId: null,
      criadoEm: new Date(0),
      atualizadoEm: new Date(0),
    };
  }
  inserir = nada;
  travar = nada;
  atualizar = nada;
  auditar = nada;
  servicoIdsDe = nada;
  adicionarServicos = nada;
  removerServicos = nada;
  listarAtivos = nada;
}

class JornadaFalsa extends RepositorioJornada {
  constructor(private readonly jornada: Jornada) {
    super();
  }
  async ler(): Promise<Jornada> {
    return this.jornada;
  }
  async lerEmLote(
    _tx: TransacaoBanco,
    _barbeariaId: string,
    ids: readonly string[],
  ): Promise<Map<string, Jornada>> {
    return new Map(await Promise.all(ids.map(async (id) => [id, await this.ler()] as const)));
  }
  substituirDia = nada;
}

class ExcecoesFalsas extends ExcecoesNoPeriodo {
  constructor(private readonly excecoes: ExcecoesDoPeriodo) {
    super();
  }
  async ler(): Promise<ExcecoesDoPeriodo> {
    return this.excecoes;
  }
  async lerEmLote(
    _tx: TransacaoBanco,
    _barbeariaId: string,
    ids: readonly string[],
  ): Promise<Map<string, ExcecoesDoPeriodo>> {
    return new Map(ids.map((id) => [id, this.excecoes]));
  }
}

class FusoFalso extends FusoDaBarbearia {
  constructor(private readonly fuso: string) {
    super();
  }
  async ler(): Promise<string> {
    return this.fuso;
  }
}

class ExecutorSemBanco extends ExecutorTransacional {
  async comBarbearia<T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>): Promise<T> {
    return trabalho({} as TransacaoBanco);
  }
  async comConta<T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>): Promise<T> {
    return trabalho({} as TransacaoBanco);
  }
  async semBarbearia<T>(trabalho: (tx: TransacaoBanco) => Promise<T>): Promise<T> {
    return trabalho({} as TransacaoBanco);
  }
}

const faixa = (diaSemana: number, inicio: number, fim: number): TrechoDoDia => ({
  diaSemana,
  inicioMinuto: inicio,
  fimMinuto: fim,
});

const sem = (): ExcecoesDoPeriodo => ({ folgas: [], ausencias: [], bloqueios: [] });

function caso(opcoes: {
  fuso: string;
  agora?: Date;
  jornada?: Jornada;
  excecoes?: ExcecoesDoPeriodo;
  ativo?: boolean;
}) {
  return new ConsultarDisponibilidade(
    new ExecutorSemBanco(),
    new ProfissionaisFalso(opcoes.ativo ?? true),
    new JornadaFalsa(opcoes.jornada ?? { faixas: [], intervalos: [] }),
    new ExcecoesFalsas(opcoes.excecoes ?? sem()),
    new ConsultarFusoDaBarbearia(new FusoFalso(opcoes.fuso)),
    new RelogioFixo(opcoes.agora ?? new Date('2026-12-22T12:00:00.000Z')),
  );
}

function pedido(data: unknown, dias: unknown = '1') {
  return {
    barbeariaId: BARBEARIA,
    papel: 'administrador' as const,
    profissionalId: PROFISSIONAL,
    data,
    dias,
  };
}

describe('disponibilidade configurada: horário de verão (P10), via caso de uso', () => {
  it('America/New_York, véspera do início de horário de verão (2027-03-13, sábado): ainda é horário padrão', async () => {
    const r = await caso({
      fuso: 'America/New_York',
      jornada: { faixas: [faixa(6, 90, 180)], intervalos: [] },
    }).executar(pedido('2027-03-13'));
    expect(r.dias[0]!.janelas).toEqual([
      {
        inicio: '01:30',
        fim: '03:00',
        // 01:30 EST = 06:30Z; 03:00 EST = 08:00Z.
        inicioEm: new Date('2027-03-13T06:30:00.000Z'),
        fimEm: new Date('2027-03-13T08:00:00.000Z'),
      },
    ]);
  });

  it('America/New_York, início de horário de verão (2027-03-14): faixa que cruza o salto', async () => {
    const r = await caso({
      fuso: 'America/New_York',
      jornada: { faixas: [faixa(DOMINGO, 90, 240)], intervalos: [] },
    }).executar(pedido('2027-03-14'));
    expect(r.dias[0]!.janelas).toEqual([
      {
        inicio: '01:30',
        fim: '04:00',
        // 01:30 EST = 06:30Z; 04:00 EDT = 08:00Z (o salto de 02:00 para 03:00 já passou).
        inicioEm: new Date('2027-03-14T06:30:00.000Z'),
        fimEm: new Date('2027-03-14T08:00:00.000Z'),
      },
    ]);
  });

  it('America/New_York, início de horário de verão: faixa 02:00-03:00 cai no salto e some', async () => {
    const r = await caso({
      fuso: 'America/New_York',
      jornada: { faixas: [faixa(DOMINGO, 120, 180)], intervalos: [] },
    }).executar(pedido('2027-03-14'));
    expect(r.dias[0]!.janelas).toEqual([]);
  });

  it('America/New_York, início de horário de verão: fim cai no salto (fim avança para 03:00)', async () => {
    const r = await caso({
      fuso: 'America/New_York',
      jornada: { faixas: [faixa(DOMINGO, 90, 150)], intervalos: [] },
    }).executar(pedido('2027-03-14'));
    expect(r.dias[0]!.janelas).toEqual([
      {
        inicio: '01:30',
        fim: '03:00',
        inicioEm: new Date('2027-03-14T06:30:00.000Z'),
        fimEm: new Date('2027-03-14T07:00:00.000Z'),
      },
    ]);
  });

  it('America/New_York, fim de horário de verão (2027-11-07): hora repetida usa a primeira ocorrência', async () => {
    const r = await caso({
      fuso: 'America/New_York',
      jornada: { faixas: [faixa(0, 90, 105)], intervalos: [] },
    }).executar(pedido('2027-11-07'));
    expect(r.dias[0]!.janelas).toEqual([
      {
        inicio: '01:30',
        fim: '01:45',
        // 01:30 EDT = 05:30Z (primeira ocorrência); 01:45 EDT = 05:45Z.
        inicioEm: new Date('2027-11-07T05:30:00.000Z'),
        fimEm: new Date('2027-11-07T05:45:00.000Z'),
      },
    ]);
  });

  it('America/New_York, fim de horário de verão: faixa 01:00-02:00 cobre as duas horas reais', async () => {
    const r = await caso({
      fuso: 'America/New_York',
      jornada: { faixas: [faixa(0, 60, 120)], intervalos: [] },
    }).executar(pedido('2027-11-07'));
    expect(r.dias[0]!.janelas).toEqual([
      {
        inicio: '01:00',
        fim: '02:00',
        inicioEm: new Date('2027-11-07T05:00:00.000Z'),
        fimEm: new Date('2027-11-07T07:00:00.000Z'),
      },
    ]);
  });

  it('America/Santiago, início de horário de verão (2027-09-05): 00:00 inexistente avança para 01:00', async () => {
    const r = await caso({
      fuso: 'America/Santiago',
      jornada: { faixas: [faixa(0, 0, 120)], intervalos: [] },
    }).executar(pedido('2027-09-05'));
    expect(r.dias[0]!.janelas).toEqual([
      {
        inicio: '01:00',
        fim: '02:00',
        // 01:00 -03 = 04:00Z; 02:00 -03 = 05:00Z.
        inicioEm: new Date('2027-09-05T04:00:00.000Z'),
        fimEm: new Date('2027-09-05T05:00:00.000Z'),
      },
    ]);
  });
});

describe('disponibilidade configurada: "hoje" no fuso da barbearia', () => {
  it('perto da meia-noite UTC, "hoje" é o dia local de São Paulo (22/12, não 23/12)', async () => {
    const r = await caso({
      fuso: 'America/Sao_Paulo',
      agora: new Date('2026-12-23T02:30:00.000Z'),
      jornada: { faixas: [faixa(TERCA, 540, 600)], intervalos: [] },
    }).executar(pedido(undefined, '2'));
    expect(r.fuso).toBe('America/Sao_Paulo');
    expect(r.dias.map((d) => d.data)).toEqual(['2026-12-22', '2026-12-23']);
    expect(r.dias[0]!.janelas[0]).toMatchObject({
      inicio: '09:00',
      inicioEm: new Date('2026-12-22T12:00:00.000Z'),
    });
  });

  it('sem data nem fuso especial, "hoje" segue o relógio em UTC', async () => {
    const r = await caso({
      fuso: 'UTC',
      agora: new Date('2026-12-23T00:10:00.000Z'),
    }).executar(pedido(undefined, '1'));
    expect(r.dias.map((d) => d.data)).toEqual(['2026-12-23']);
  });

  it('o profissional inativo some para quem não é administrador', async () => {
    const caso0 = caso({ fuso: 'UTC', ativo: false });
    await expect(caso0.executar({ ...pedido('2027-01-10'), papel: 'cliente' })).rejects.toThrow(
      ProfissionalNaoEncontradoError,
    );
    const admin = await caso0.executar(pedido('2027-01-10'));
    expect(admin.dias[0]!.janelas).toEqual([]);
  });
});

describe('disponibilidade configurada: folga, ausência e combinações', () => {
  const domingoComJornada: Jornada = { faixas: [faixa(DOMINGO, 540, 720)], intervalos: [] };

  it('folga em 2027-01-10 (domingo) zera a jornada de domingo', async () => {
    const r = await caso({
      fuso: 'America/Sao_Paulo',
      jornada: domingoComJornada,
      excecoes: { ...sem(), folgas: [{ data: '2027-01-10' }] },
    }).executar(pedido('2027-01-10'));
    expect(r.dias[0]!.janelas).toEqual([]);
  });

  it('sem folga, a mesma jornada de domingo gera a janela inteira', async () => {
    const r = await caso({ fuso: 'America/Sao_Paulo', jornada: domingoComJornada }).executar(
      pedido('2027-01-10'),
    );
    expect(r.dias[0]!.janelas).toMatchObject([{ inicio: '09:00', fim: '12:00' }]);
  });

  it('ausência que começa antes e termina depois do dia zera o dia; no dia seguinte à ausência, volta', () => {
    const regras: RegrasDeHorario = {
      faixas: [faixa(DOMINGO, 540, 720)],
      intervalos: [],
      folgas: [],
      ausencias: [{ dataInicio: '2027-01-08', dataFim: '2027-01-12' }],
      bloqueios: [],
    };
    expect(calcularDisponibilidadeConfigurada(regras, '2027-01-10', 'UTC')).toEqual([]);
    // Domingo seguinte, 2027-01-17, já está fora da ausência: a jornada volta a valer.
    expect(calcularDisponibilidadeConfigurada(regras, '2027-01-17', 'UTC')).toHaveLength(1);
    // Mesmo dia sem a ausência: a jornada de domingo gera a janela.
    const semAusencia = { ...regras, ausencias: [] };
    expect(calcularDisponibilidadeConfigurada(semAusencia, '2027-01-10', 'UTC')).toHaveLength(1);
  });

  it('matriz: intervalo e bloqueio sobrepostos recortam uma vez; bloqueio fora da jornada e em outro dia não mudam nada', () => {
    const base: RegrasDeHorario = {
      faixas: [faixa(TERCA, 540, 1080)],
      intervalos: [faixa(TERCA, 720, 780)],
      folgas: [],
      ausencias: [],
      bloqueios: [],
    };
    const com = (bloqueios: RegrasDeHorario['bloqueios']) =>
      calcularDisponibilidadeConfigurada({ ...base, bloqueios }, '2026-12-22', 'UTC').map((j) => [
        j.inicio,
        j.fim,
      ]);

    expect(com([])).toEqual([
      ['09:00', '12:00'],
      ['13:00', '18:00'],
    ]);
    // Bloqueio 11:30-12:30 corta a faixa antes do intervalo 12:00-13:00 e a parte depois dele.
    expect(com([{ data: '2026-12-22', inicioMinuto: 690, fimMinuto: 750 }])).toEqual([
      ['09:00', '11:30'],
      ['13:00', '18:00'],
    ]);
    expect(com([{ data: '2026-12-22', inicioMinuto: 0, fimMinuto: 300 }])).toEqual([
      ['09:00', '12:00'],
      ['13:00', '18:00'],
    ]);
    expect(com([{ data: '2026-12-23', inicioMinuto: 540, fimMinuto: 1080 }])).toEqual([
      ['09:00', '12:00'],
      ['13:00', '18:00'],
    ]);
    expect(com([{ data: '2026-12-22', inicioMinuto: 540, fimMinuto: 1080 }])).toEqual([]);
  });

  it('faixas contíguas formam um bloco; intervalo que cabe na união é válido e recorta o bloco', () => {
    const regras: RegrasDeHorario = {
      faixas: [faixa(TERCA, 540, 720), faixa(TERCA, 720, 1080)],
      intervalos: [faixa(TERCA, 660, 780)],
      folgas: [],
      ausencias: [],
      bloqueios: [],
    };
    const janelas = calcularDisponibilidadeConfigurada(regras, '2026-12-22', 'UTC');
    expect(janelas.map((j) => [j.inicio, j.fim])).toEqual([
      ['09:00', '11:00'],
      ['13:00', '18:00'],
    ]);
  });

  it('bloqueio com fim em 24:00 fecha até o fim do dia', () => {
    const regras: RegrasDeHorario = {
      faixas: [faixa(TERCA, 1200, 1440)],
      intervalos: [],
      folgas: [],
      ausencias: [],
      bloqueios: [{ data: '2026-12-22', inicioMinuto: 1320, fimMinuto: 1440 }],
    };
    const janelas = calcularDisponibilidadeConfigurada(regras, '2026-12-22', 'UTC');
    expect(janelas.map((j) => [j.inicio, j.fim])).toEqual([['20:00', '22:00']]);
    // Janela com término em 24:00 mostra o texto `24:00`, não `00:00`.
    const sem = calcularDisponibilidadeConfigurada(
      { ...regras, bloqueios: [] },
      '2026-12-22',
      'UTC',
    );
    expect(sem.map((j) => [j.inicio, j.fim])).toEqual([['20:00', '24:00']]);
  });
});
