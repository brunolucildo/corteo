import { beforeEach, describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { PublicadorEventos, type EventoDominio } from '../../../shared/eventos.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import { ClientesDaBarbearia } from '../../clientes/index.js';
import { ProfissionaisDaBarbearia, type DiaDeHorarios } from '../../profissionais/index.js';
import { ServicosDaBarbearia, type ServicoParaAgendar } from '../../servicos/index.js';
import { CriarAgendamento } from './criar-agendamento.js';
import {
  AgendamentoNaoPermitidoError,
  ConflitoDeHorarioError,
  DadosAgendamentoInvalidosError,
  RegraVioladaError,
} from './erros.js';
import type { EscolherProfissional } from './escolher-profissional.js';
import {
  RepositorioAgendamento,
  type Agendamento,
  type AuditoriaAgendamento,
  type NovoAgendamento,
  type RecorteDeAgendamentos,
} from './portas.js';
import { VisaoDeAgendamentos } from './visao.js';

const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const PROFISSIONAL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OUTRO_PROFISSIONAL = 'abababab-abab-4bab-8bab-abababababab';
const CLIENTE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OUTRO_CLIENTE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CORTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BARBA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CONTA = '99999999-9999-4999-8999-999999999999';
const AGORA = new Date('2027-01-10T12:00:00.000Z');

/** Estado dos dublês: `passos` registra a ordem das travas e leituras. */
let passos: string[];
let gravados: (NovoAgendamento & { id: string })[];
let publicados: EventoDominio[];
let auditorias: AuditoriaAgendamento[];
let situacao: {
  profissionalAtivo: boolean;
  clienteAtivo: boolean;
  executa: boolean;
  disponivel: boolean;
  conflito: boolean;
  clienteDaConta: string | undefined;
  desativados: string[];
  ocupados: string[];
  servicos: ServicoParaAgendar[];
};

class Profissionais extends ProfissionaisDaBarbearia {
  async travar(_tx: TransacaoBanco, _barbearia: string, id: string) {
    passos.push('travar-profissional');
    return { ativo: situacao.profissionalAtivo && !situacao.desativados.includes(id) };
  }
  async executaTodos() {
    passos.push('executa');
    return situacao.executa;
  }
  async estaDisponivel() {
    passos.push('disponibilidade');
    return situacao.disponivel;
  }
  async consultar() {
    return { ativo: situacao.profissionalAtivo };
  }
  async candidatos(): Promise<string[]> {
    return [];
  }
  async horariosDe() {
    return new Map<string, Map<string, DiaDeHorarios>>();
  }
  async idDaConta() {
    return undefined;
  }
  async resumir(_tx: TransacaoBanco, _barbearia: string, ids: string[]) {
    return ids.map((id) => ({ id, nome: 'Profissional Fictício' }));
  }
}

class Clientes extends ClientesDaBarbearia {
  async travarAtivo() {
    passos.push('travar-cliente');
    return situacao.clienteAtivo;
  }
  async estaAtivo() {
    return situacao.clienteAtivo;
  }
  async idDaConta() {
    return situacao.clienteDaConta;
  }
  async resumir(_tx: TransacaoBanco, _barbearia: string, ids: string[]) {
    return ids.map((id) => ({ id, nome: 'Cliente Fictício' }));
  }
}

class Servicos extends ServicosDaBarbearia {
  async travarAtivos(): Promise<string[]> {
    return [];
  }
  async travarParaAgendar(_tx: TransacaoBanco, _barbearia: string, ids: string[]) {
    passos.push('travar-servicos');
    return situacao.servicos.filter((s) => ids.includes(s.id));
  }
  async resumir() {
    return [];
  }
  async lerParaConsulta() {
    return [];
  }
}

class Repositorio extends RepositorioAgendamento {
  async travarChave() {
    passos.push('travar-chave');
  }
  async buscarPorChave(_tx: TransacaoBanco, _b: string, _conta: string, chave: string) {
    passos.push('buscar-chave');
    const achado = gravados.find((a) => a.chaveIdempotencia === chave);
    return achado ? { id: achado.id, resumoPedido: achado.resumoPedido! } : undefined;
  }
  async inserir(_tx: TransacaoBanco, _barbearia: string, novo: NovoAgendamento) {
    passos.push('inserir');
    if (situacao.conflito || situacao.ocupados.includes(novo.profissionalId)) {
      throw new ConflitoDeHorarioError();
    }
    const id = `ffffffff-ffff-4fff-8fff-${String(gravados.length).padStart(12, '0')}`;
    gravados.push({ ...novo, id });
    return id;
  }
  async buscar(_tx: TransacaoBanco, _barbearia: string, id: string): Promise<Agendamento> {
    const { mudanca, ...achado } = gravados.find((a) => a.id === id)!;
    return { ...achado, motivoCancelamento: null, atualizadoEm: AGORA, historico: [mudanca] };
  }
  async travar() {
    return undefined;
  }
  async cancelar() {}
  async listar(_tx: TransacaoBanco, _barbearia: string, _recorte: RecorteDeAgendamentos) {
    return { itens: [], total: 0 };
  }
  async ocupacoes() {
    return [];
  }
  async cargaDoDia() {
    return new Map<string, number>();
  }
  async registrarEvento() {
    passos.push('evento');
  }
  async auditar(_tx: TransacaoBanco, _barbearia: string, registro: AuditoriaAgendamento) {
    passos.push('auditar');
    auditorias.push(registro);
  }
}

class Publicador extends PublicadorEventos {
  assinar(): void {}
  async publicar<E extends EventoDominio>(evento: E) {
    publicados.push(evento);
  }
}

const executor = {
  comBarbearia: <T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>) =>
    trabalho({} as TransacaoBanco),
} as ExecutorTransacional;

const relogio = new RelogioFixo(AGORA);
let criar: CriarAgendamento;

beforeEach(() => {
  passos = [];
  gravados = [];
  publicados = [];
  auditorias = [];
  relogio.definir(AGORA);
  situacao = {
    profissionalAtivo: true,
    clienteAtivo: true,
    executa: true,
    disponivel: true,
    conflito: false,
    clienteDaConta: CLIENTE,
    desativados: [],
    ocupados: [],
    servicos: [
      {
        id: CORTE,
        nome: 'Corte',
        precoCentavos: 4000,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 10,
      },
      {
        id: BARBA,
        nome: 'Barba',
        precoCentavos: 3000,
        duracaoMinutos: 20,
        tempoAdicionalMinutos: 5,
      },
    ],
  };
  const profissionais = new Profissionais();
  const clientes = new Clientes();
  criar = new CriarAgendamento(
    executor,
    new Repositorio(),
    profissionais,
    new Servicos(),
    clientes,
    new VisaoDeAgendamentos(profissionais, clientes),
    new Publicador(),
    relogio,
    // A consulta de candidatos é dublê; a regra real está nos testes de integração.
    {
      candidatos: async () => {
        passos.push('candidatos');
        return [PROFISSIONAL, OUTRO_PROFISSIONAL];
      },
    } as unknown as EscolherProfissional,
  );
});

function pedir(parcial: Record<string, unknown> = {}, papel: Papel = 'administrador') {
  return criar.executar({
    barbeariaId: BARBEARIA,
    contaId: CONTA,
    papel,
    entrada: {
      clienteId: CLIENTE,
      profissionalId: PROFISSIONAL,
      servicoIds: [BARBA, CORTE],
      inicio: '2027-01-11T10:00:00Z',
      observacoes: undefined,
      chave: undefined,
      ...parcial,
    },
  });
}

async function recusa(promessa: Promise<unknown>): Promise<Error> {
  try {
    await promessa;
  } catch (erro) {
    return erro as Error;
  }
  throw new Error('esperava recusa');
}

describe('CriarAgendamento', () => {
  it('trava na ordem profissional, serviços, cliente e só então valida e grava', async () => {
    await pedir();
    expect(passos).toEqual([
      'travar-profissional',
      'travar-servicos',
      'travar-cliente',
      'executa',
      'disponibilidade',
      'inserir',
      'evento',
      'auditar',
    ]);
  });

  it('publica o evento só com identificadores e horários; só o administrador audita', async () => {
    const criado = await pedir({ observacoes: 'Texto fictício' });
    expect(publicados).toEqual([
      {
        nome: 'AgendamentoCriado',
        tenantId: BARBEARIA,
        agendamentoId: criado.id,
        clienteId: CLIENTE,
        profissionalId: PROFISSIONAL,
        inicio: '2027-01-11T10:00:00.000Z',
        fim: '2027-01-11T11:00:00.000Z',
        atorContaId: CONTA,
        atorPapel: 'administrador',
      },
    ]);
    expect(auditorias).toEqual([
      {
        acao: 'agendamento.criado',
        agendamentoId: criado.id,
        atorContaId: CONTA,
        ocorridaEm: AGORA,
      },
    ]);
    await pedir({ clienteId: undefined }, 'cliente');
    expect(auditorias).toHaveLength(1);
    expect(publicados).toHaveLength(2);
  });

  it('congela os itens na ordem pedida, calcula o fim e registra a primeira mudança', async () => {
    const criado = await pedir({ observacoes: 'Texto fictício' });
    expect(criado).toMatchObject({
      status: 'agendado',
      origem: 'administrador',
      observacoes: 'Texto fictício',
      inicio: new Date('2027-01-11T10:00:00Z'),
      fim: new Date('2027-01-11T11:00:00Z'),
      cliente: { id: CLIENTE },
      motivoCancelamento: null,
    });
    expect(criado.itens.map((i) => [i.servicoId, i.precoCentavos])).toEqual([
      [BARBA, 3000],
      [CORTE, 4000],
    ]);
    expect(criado.historico).toEqual([
      {
        statusAnterior: null,
        statusNovo: 'agendado',
        atorContaId: CONTA,
        atorPapel: 'administrador',
        ocorridoEm: AGORA,
      },
    ]);
    expect(gravados[0]).toMatchObject({ chaveIdempotencia: null, resumoPedido: null });
  });

  it('o cliente agenda só para si e não recebe id do cliente, motivo nem ator', async () => {
    const criado = await pedir({ clienteId: undefined }, 'cliente');
    expect(criado.origem).toBe('cliente');
    expect(criado.cliente).toEqual({ nome: 'Cliente Fictício' });
    expect(criado).not.toHaveProperty('motivoCancelamento');
    expect(Object.keys(criado.historico[0]!).sort()).toEqual([
      'ocorridoEm',
      'statusAnterior',
      'statusNovo',
    ]);
    expect(await recusa(pedir({ clienteId: OUTRO_CLIENTE }, 'cliente'))).toBeInstanceOf(
      AgendamentoNaoPermitidoError,
    );
    expect(gravados).toHaveLength(1);
  });

  it('o barbeiro não cria', async () => {
    expect(await recusa(pedir({}, 'barbeiro'))).toBeInstanceOf(AgendamentoNaoPermitidoError);
    expect(gravados).toHaveLength(0);
  });

  it('cliente sem cadastro recebe 422', async () => {
    situacao.clienteDaConta = undefined;
    expect(await recusa(pedir({ clienteId: undefined }, 'cliente'))).toBeInstanceOf(
      RegraVioladaError,
    );
  });

  it('cliente, profissional ou serviço indisponível têm a mesma mensagem', async () => {
    const mensagens: string[] = [];
    situacao.clienteAtivo = false;
    mensagens.push((await recusa(pedir())).message);
    situacao.clienteAtivo = true;
    situacao.profissionalAtivo = false;
    mensagens.push((await recusa(pedir())).message);
    situacao.profissionalAtivo = true;
    situacao.servicos = situacao.servicos.slice(0, 1);
    mensagens.push((await recusa(pedir())).message);
    expect(new Set(mensagens).size).toBe(1);
    expect(gravados).toHaveLength(0);
  });

  it('recusa o início no instante atual ou no passado', async () => {
    for (const inicio of ['2027-01-10T12:00:00Z', '2027-01-10T11:59:00Z']) {
      const erro = await recusa(pedir({ inicio }));
      expect(erro).toBeInstanceOf(RegraVioladaError);
      expect((erro as RegraVioladaError).erros.map((e) => e.campo)).toEqual(['inicio']);
    }
    await expect(pedir({ inicio: '2027-01-10T12:01:00Z' })).resolves.toBeDefined();
  });

  it('recusa serviço não executado e horário indisponível', async () => {
    situacao.executa = false;
    expect(await recusa(pedir())).toBeInstanceOf(RegraVioladaError);
    situacao.executa = true;
    situacao.disponivel = false;
    expect(await recusa(pedir())).toBeInstanceOf(RegraVioladaError);
    expect(gravados).toHaveLength(0);
  });

  it('não consulta conflito: o que o banco recusar sobe como veio', async () => {
    situacao.conflito = true;
    expect(await recusa(pedir())).toBeInstanceOf(ConflitoDeHorarioError);
  });

  it('entrada malformada não abre transação', async () => {
    expect(await recusa(pedir({ servicoIds: [] }))).toBeInstanceOf(DadosAgendamentoInvalidosError);
    expect(passos).toEqual([]);
  });
});

describe('CriarAgendamento com Idempotency-Key', () => {
  const chave = 'chave-ficticia-1';

  it('trava e busca a chave antes de qualquer validação', async () => {
    await pedir({ chave });
    expect(passos.slice(0, 3)).toEqual(['travar-chave', 'buscar-chave', 'travar-profissional']);
  });

  it('a repetição devolve o primeiro, mesmo depois de o início passar', async () => {
    const primeiro = await pedir({ chave });
    relogio.definir(new Date('2027-02-01T00:00:00Z'));
    situacao.disponivel = false;
    passos = [];
    const repetido = await pedir({ chave, servicoIds: [CORTE, BARBA] });
    expect(repetido.id).toBe(primeiro.id);
    expect(passos).toEqual(['travar-chave', 'buscar-chave']);
    expect(gravados).toHaveLength(1);
    expect(publicados).toHaveLength(1);
  });

  it.each([
    { observacoes: 'outra' },
    { inicio: '2027-01-11T11:00:00Z' },
    { servicoIds: [CORTE] },
    { clienteId: OUTRO_CLIENTE },
  ])('a chave com outro conteúdo (%j) é 422', async (parcial) => {
    await pedir({ chave });
    const erro = await recusa(pedir({ chave, ...parcial }));
    expect(erro).toBeInstanceOf(RegraVioladaError);
    expect(gravados).toHaveLength(1);
  });

  it('o cliente pode omitir ou repetir o próprio id na repetição', async () => {
    const primeiro = await pedir({ chave, clienteId: undefined }, 'cliente');
    expect((await pedir({ chave }, 'cliente')).id).toBe(primeiro.id);
  });
});

describe('CriarAgendamento com "qualquer profissional"', () => {
  const qualquer = { profissionalId: 'qualquer' };

  it('tenta os candidatos na ordem e informa quem foi atribuído', async () => {
    expect((await pedir(qualquer)).profissional.id).toBe(PROFISSIONAL);
    expect(publicados).toHaveLength(1);
  });

  it.each(['ocupados', 'desativados'] as const)(
    'recusa do profissional (%s) passa ao próximo, sem evento da tentativa perdida',
    async (motivo) => {
      situacao[motivo] = [PROFISSIONAL];
      expect((await pedir(qualquer)).profissional.id).toBe(OUTRO_PROFISSIONAL);
      expect(gravados).toHaveLength(1);
      expect(publicados).toHaveLength(1);
      expect(auditorias).toHaveLength(1);
    },
  );

  it('esgotados os candidatos é conflito (409)', async () => {
    situacao.ocupados = [PROFISSIONAL, OUTRO_PROFISSIONAL];
    expect(await recusa(pedir(qualquer))).toBeInstanceOf(ConflitoDeHorarioError);
    expect(publicados).toHaveLength(0);
  });

  it('recusa que não é do profissional encerra na hora', async () => {
    situacao.clienteAtivo = false;
    expect(await recusa(pedir(qualquer))).toBeInstanceOf(RegraVioladaError);
    expect(passos.filter((passo) => passo === 'travar-profissional')).toHaveLength(1);
  });

  it('a repetição devolve o existente sem escolher de novo', async () => {
    const chave = 'chave-qualquer-1';
    const primeiro = await pedir({ ...qualquer, chave });
    passos = [];
    expect((await pedir({ ...qualquer, chave })).id).toBe(primeiro.id);
    expect(passos).toEqual(['travar-chave', 'buscar-chave']);
  });
});
