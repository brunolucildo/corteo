import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acompanharFluxo, criarLeitorSse, type SessaoDosEventos } from './eventos';
import {
  criarClienteApi,
  type ArmazenamentoRenovacao,
  type EstadoAoVivo,
  type EventoTempoReal,
} from './index';

// Dados FICTÍCIOS. O fluxo é um `ReadableStream` controlado pelo teste; o tempo é o falso do Vitest.
const BASE = 'http://api.teste';
const BARBEARIA = 'barbearia-ficticia';

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const problema = (status: number): Response => json({ status }, status);
const texto = new TextEncoder();
const bloco = (objeto: unknown): string =>
  `id: ${(objeto as { id: string }).id}\ndata: ${JSON.stringify(objeto)}\n\n`;
const evento = (tipo: string, extra: object = {}) => ({
  id: `id-${tipo}`,
  tipo,
  instante: '2027-01-05T12:00:00.000Z',
  ...extra,
});
const ABERTA = bloco(evento('conexao.aberta'));
const encerrada = (motivo: string): string => bloco(evento('conexao.encerrada', { motivo }));

interface Fluxo {
  resposta: Response;
  cabecalhos: Headers;
  url: string;
  abortado: () => boolean;
  enviar(pedaco: string | Uint8Array): Promise<void>;
  fechar(): Promise<void>;
}

/** Espera as promessas pendentes sem andar o relógio. */
const assentar = () => vi.advanceTimersByTimeAsync(0);
const avancar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** API falsa: cada `GET /v1/eventos` consome a próxima resposta da fila (padrão: fluxo aberto). */
function api() {
  const fluxos: Fluxo[] = [];
  const fila: (number | 'sem_rede' | 'sem_resposta')[] = [];
  const caminhos: string[] = [];
  const renovacoes: number[] = [];
  const estado = { renovar: 200 };
  let n = 0;
  vi.stubGlobal('fetch', async (requisicao: Request, init?: RequestInit) => {
    const { pathname } = new URL(requisicao.url);
    caminhos.push(pathname);
    if (pathname === '/v1/autenticacao/entrar') {
      return json({ tokenAcesso: 'acesso-0', tokenRenovacao: 'refresh-0' });
    }
    if (pathname === '/v1/autenticacao/renovar') {
      renovacoes.push(++n);
      return estado.renovar === 200
        ? json({ tokenAcesso: `acesso-${n}`, tokenRenovacao: `refresh-${n}` })
        : problema(estado.renovar);
    }
    if (pathname === '/v1/autenticacao/sair') return new Response(null, { status: 204 });
    if (pathname !== '/v1/eventos') throw new Error(`rota inesperada: ${pathname}`);
    const proxima = fila.shift();
    if (proxima === 'sem_rede') throw new TypeError('sem rede');
    const sinal = init?.signal ?? requisicao.signal;
    if (proxima === 'sem_resposta') {
      return new Promise<Response>((_, rejeitar) => {
        sinal.addEventListener('abort', () => rejeitar(new Error('abortado')));
      });
    }
    if (proxima !== undefined) return problema(proxima);
    let controle!: ReadableStreamDefaultController<Uint8Array>;
    const corpo = new ReadableStream<Uint8Array>({ start: (c) => void (controle = c) });
    const resposta = new Response(corpo, { headers: { 'Content-Type': 'text/event-stream' } });
    fluxos.push({
      resposta,
      cabecalhos: requisicao.headers,
      url: requisicao.url,
      abortado: () => sinal.aborted,
      enviar: async (pedaco) => {
        controle.enqueue(typeof pedaco === 'string' ? texto.encode(pedaco) : pedaco);
        await assentar();
      },
      fechar: async () => {
        controle.close();
        await assentar();
      },
    });
    return resposta;
  });
  return {
    fluxos,
    fila,
    estado,
    renovacoes,
    pedidos: () => caminhos.filter((c) => c === '/v1/eventos').length,
    ultimo: () => fluxos.at(-1)!,
  };
}

const cofre: ArmazenamentoRenovacao = {
  ler: async () => 'refresh-guardado',
  gravar: async () => undefined,
  apagar: async () => undefined,
};

async function acompanhar(barbearia = BARBEARIA) {
  const cliente = criarClienteApi(BASE, { modo: 'corpo', armazenamento: cofre });
  await cliente.entrar('p@exemplo.invalid', 'Senha#123');
  const perdas = vi.fn();
  cliente.aoPerderSessao(perdas);
  const eventos: EventoTempoReal[] = [];
  const estados: EstadoAoVivo[] = [];
  const fechar = cliente.acompanharEventos(barbearia, {
    aoEvento: (e) => eventos.push(e),
    aoEstado: (e) => estados.push(e),
  });
  await assentar();
  return { cliente, fechar, perdas, eventos, estados };
}

beforeEach(() => {
  vi.useFakeTimers();
  // Sem variação: a espera fica exatamente 1 s, 2 s, 4 s...
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('leitor de SSE', () => {
  const lerPartido = (bytes: Uint8Array, tamanho: number): string[] => {
    const dados: string[] = [];
    const leitor = criarLeitorSse((d) => dados.push(d));
    for (let i = 0; i < bytes.length; i += tamanho) leitor(bytes.subarray(i, i + tamanho));
    return dados;
  };

  it.each([1, 2, 3, 7, 1000])('aguenta blocos de %i byte(s): CRLF, UTF-8 e comentários', (t) => {
    const bytes = texto.encode(
      ': batimento\r\n\r\nid: 1\r\ndata: {"a":"é€"}\r\n\r\ndata: dois\ndata: linhas\n\ndata:sem-espaco\r\r',
    );
    expect(lerPartido(bytes, t)).toEqual(['{"a":"é€"}', 'dois\nlinhas', 'sem-espaco']);
  });

  it('não entrega bloco sem a linha em branco final', () => {
    expect(lerPartido(texto.encode('data: pela metade\n'), 100)).toEqual([]);
  });
});

describe('acompanharEventos', () => {
  it('manda o token e a barbearia nos cabeçalhos, nunca na URL, e fica ao vivo', async () => {
    const servidor = api();
    const { estados, eventos } = await acompanhar();
    const fluxo = servidor.ultimo();
    expect(fluxo.url).toBe(`${BASE}/v1/eventos`);
    expect(fluxo.cabecalhos.get('Authorization')).toBe('Bearer acesso-0');
    expect(fluxo.cabecalhos.get('X-Barbearia')).toBe(BARBEARIA);
    expect(estados).toEqual(['conectando']);
    await fluxo.enviar('\n');
    await fluxo.enviar(ABERTA);
    await fluxo.enviar(bloco(evento('tipo.do_futuro')));
    await fluxo.enviar('data: nao-e-json\n\n');
    await fluxo.enviar(bloco(evento('agendamento.criado', { agendamentoId: 'ag-1' })));
    expect(estados).toEqual(['conectando', 'ao_vivo']);
    expect(eventos.map((e) => e.tipo)).toEqual(['conexao.aberta', 'agendamento.criado']);
  });

  it('na queda, avisa indisponível e reabre com espera crescente até 30 s', async () => {
    const servidor = api();
    const { estados } = await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    servidor.fila.push('sem_rede', 503, 500, 'sem_rede', 'sem_rede', 'sem_rede', 'sem_rede');
    await servidor.ultimo().fechar();
    expect(estados.at(-1)).toBe('indisponivel');
    for (const [i, espera] of [1, 2, 4, 8, 16, 30, 30, 30].entries()) {
      await avancar(espera * 1000 - 1);
      expect(servidor.pedidos()).toBe(i + 1);
      await avancar(1);
      expect(servidor.pedidos()).toBe(i + 2);
    }
    await servidor.ultimo().enviar(ABERTA);
    expect(estados.at(-1)).toBe('ao_vivo');
    // Depois de abrir, a espera volta ao começo.
    await servidor.ultimo().enviar(encerrada('servidor'));
    await avancar(1000);
    expect(servidor.pedidos()).toBe(10);
  });

  it('60 s sem nenhum byte derruba e reabre; o batimento adia o prazo', async () => {
    const servidor = api();
    const { estados } = await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    await avancar(59_000);
    await servidor.ultimo().enviar(': batimento\n\n');
    await avancar(59_000);
    expect(servidor.pedidos()).toBe(1);
    await avancar(1_000);
    expect(estados.at(-1)).toBe('indisponivel');
    expect(servidor.fluxos[0]!.abortado()).toBe(true);
    await avancar(1_000);
    expect(servidor.pedidos()).toBe(2);
  });

  it('10 s sem cabeçalhos desiste e tenta de novo', async () => {
    const servidor = api();
    servidor.fila.push('sem_resposta');
    await acompanhar();
    await avancar(11_000);
    expect(servidor.pedidos()).toBe(2);
  });

  it('sessão expirada: renova uma vez e reabre com o token novo', async () => {
    const servidor = api();
    await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    await servidor.ultimo().enviar(encerrada('sessao_expirada'));
    expect(servidor.renovacoes).toEqual([1]);
    expect(servidor.ultimo().cabecalhos.get('Authorization')).toBe('Bearer acesso-1');
  });

  it('várias conexões e uma chamada comum dividem a mesma renovação', async () => {
    const servidor = api();
    const { cliente } = await acompanhar();
    cliente.acompanharEventos('outra-barbearia', {});
    await assentar();
    const [a, b] = servidor.fluxos;
    // As duas expiram ao mesmo tempo.
    void a!.enviar(encerrada('sessao_expirada'));
    await b!.enviar(encerrada('sessao_expirada'));
    expect(servidor.renovacoes).toEqual([1]);
    expect(servidor.pedidos()).toBe(4);
  });

  it('se o token em memória já mudou desde a abertura, reabre sem renovar', async () => {
    const servidor = api();
    const { cliente } = await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    cliente.acompanharEventos('outra', {});
    await assentar();
    await servidor.ultimo().enviar(encerrada('sessao_expirada'));
    expect(servidor.renovacoes).toEqual([1]);
    await servidor.fluxos[0]!.enviar(encerrada('sessao_expirada'));
    expect(servidor.renovacoes).toEqual([1]);
    expect(servidor.ultimo().cabecalhos.get('Authorization')).toBe('Bearer acesso-1');
  });

  it('401 na abertura renova; o segundo 401 seguido perde a sessão e para', async () => {
    const servidor = api();
    servidor.fila.push(401, 401);
    const { perdas, estados } = await acompanhar();
    await avancar(120_000);
    expect(servidor.renovacoes).toEqual([1]);
    expect(servidor.pedidos()).toBe(2);
    expect(perdas).toHaveBeenCalledTimes(1);
    expect(estados.at(-1)).toBe('indisponivel');
  });

  it('renovação recusada perde a sessão; fora do ar, tenta depois', async () => {
    const servidor = api();
    servidor.estado.renovar = 503;
    servidor.fila.push(401);
    const { perdas } = await acompanhar();
    expect(perdas).not.toHaveBeenCalled();
    servidor.estado.renovar = 401;
    await avancar(2_000);
    // Sem acesso em memória, renova antes de abrir outro fluxo.
    expect(perdas).toHaveBeenCalledTimes(1);
    await avancar(120_000);
    expect(servidor.pedidos()).toBe(1);
  });

  it('acesso alterado reabre na hora; o 403 seguinte para', async () => {
    const servidor = api();
    const { estados } = await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    servidor.fila.push(403);
    await servidor.ultimo().enviar(encerrada('acesso_alterado'));
    await avancar(120_000);
    expect(servidor.pedidos()).toBe(2);
    expect(estados.at(-1)).toBe('indisponivel');
  });

  it('acesso alterado repetido, sem conexao.aberta no meio, não reabre de novo na hora', async () => {
    const servidor = api();
    await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    await servidor.ultimo().enviar(encerrada('acesso_alterado'));
    expect(servidor.pedidos()).toBe(2);
    // A reabertura cai de novo, sem ter recebido `conexao.aberta`: o plano diz "reabre uma vez".
    // Nada de nova tentativa logo em seguida (o silêncio de 60 s não entra aqui).
    await servidor.ultimo().enviar(encerrada('acesso_alterado'));
    await avancar(1_000);
    expect(servidor.pedidos()).toBe(2);
  });

  it.each([400, 403])('%i na abertura para sem tentar de novo', async (status) => {
    const servidor = api();
    servidor.fila.push(status);
    const { estados } = await acompanhar();
    await avancar(120_000);
    expect(servidor.pedidos()).toBe(1);
    expect(estados).toEqual(['conectando', 'indisponivel']);
  });

  it('motivo limite não reconecta sozinho (sem laço entre abas)', async () => {
    const servidor = api();
    const { estados } = await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    await servidor.ultimo().enviar(encerrada('limite'));
    await avancar(120_000);
    expect(servidor.pedidos()).toBe(1);
    expect(estados.at(-1)).toBe('indisponivel');
  });

  it('fechar aborta o fluxo e não tenta mais', async () => {
    const servidor = api();
    const { fechar, estados } = await acompanhar();
    await servidor.ultimo().enviar(ABERTA);
    fechar();
    await avancar(120_000);
    expect(servidor.ultimo().abortado()).toBe(true);
    expect(servidor.pedidos()).toBe(1);
    expect(estados).toEqual(['conectando', 'ao_vivo']);
  });

  it('sair fecha todas as conexões', async () => {
    const servidor = api();
    const { cliente, perdas } = await acompanhar();
    cliente.acompanharEventos('outra', {});
    await assentar();
    await cliente.sair();
    await avancar(120_000);
    expect(servidor.fluxos.map((f) => f.abortado())).toEqual([true, true]);
    expect(servidor.pedidos()).toBe(2);
    expect(perdas).not.toHaveBeenCalled();
  });

  it('a perda de sessão fecha todas as conexões', async () => {
    const servidor = api();
    const { cliente, perdas } = await acompanhar();
    cliente.acompanharEventos('outra', {});
    await assentar();
    servidor.estado.renovar = 401;
    await servidor.fluxos[0]!.enviar(encerrada('sessao_expirada'));
    await avancar(120_000);
    expect(perdas).toHaveBeenCalledTimes(1);
    expect(servidor.fluxos[1]!.abortado()).toBe(true);
    expect(servidor.pedidos()).toBe(2);
  });
});

describe('401 na abertura e a renovação', () => {
  /** Sessão falsa: cada renovação troca o token, salvo quando o teste manda lançar. */
  function sessaoFalsa() {
    let n = 0;
    const estado = { lancar: false, renovacoes: 0 };
    const perder = vi.fn(async () => undefined);
    const sessao: SessaoDosEventos = {
      url: `${BASE}/v1/eventos`,
      token: () => `token-${n}`,
      renovar: async () => {
        estado.renovacoes++;
        if (estado.lancar) throw new Error('trava indisponível');
        n++;
        return 'ativa';
      },
      perder,
      saindo: () => false,
    };
    return { sessao, estado, perder };
  }

  it('renovação que lança: o 401 seguinte, com o mesmo token, não perde a sessão', async () => {
    const servidor = api();
    const { sessao, estado, perder } = sessaoFalsa();
    estado.lancar = true;
    servidor.fila.push(401, 401);
    const fechar = acompanharFluxo(sessao, BARBEARIA, {});
    await avancar(60_000);
    expect(perder).not.toHaveBeenCalled();
    expect(estado.renovacoes).toBe(2);
    expect(servidor.pedidos()).toBe(3);
    fechar();
  });

  it('outro fim entre dois 401 zera a contagem: renova de novo', async () => {
    const servidor = api();
    const { sessao, estado, perder } = sessaoFalsa();
    servidor.fila.push(401, 'sem_rede', 503, 401);
    const fechar = acompanharFluxo(sessao, BARBEARIA, {});
    await avancar(60_000);
    expect(perder).not.toHaveBeenCalled();
    expect(estado.renovacoes).toBe(2);
    expect(servidor.pedidos()).toBe(5);
    fechar();
  });

  it('401 com o token novo, logo depois da renovação, perde a sessão', async () => {
    const servidor = api();
    const { sessao, estado, perder } = sessaoFalsa();
    servidor.fila.push(401, 401);
    acompanharFluxo(sessao, BARBEARIA, {});
    await avancar(60_000);
    expect(perder).toHaveBeenCalledTimes(1);
    expect(estado.renovacoes).toBe(1);
    expect(servidor.pedidos()).toBe(2);
  });
});

describe('exceção em quem consome', () => {
  it('aoEvento e aoEstado que lançam não derrubam o fluxo nem viram laço', async () => {
    const servidor = api();
    const cliente = criarClienteApi(BASE, { modo: 'corpo', armazenamento: cofre });
    await cliente.entrar('p@exemplo.invalid', 'Senha#123');
    const falhar = vi.fn(() => {
      throw new Error('defeito da tela');
    });
    const fechar = cliente.acompanharEventos(BARBEARIA, { aoEvento: falhar, aoEstado: falhar });
    await assentar();
    await servidor.ultimo().enviar(ABERTA);
    await servidor.ultimo().enviar(bloco(evento('agendamento.criado')));
    await avancar(30_000);
    expect(servidor.pedidos()).toBe(1);
    expect(servidor.ultimo().abortado()).toBe(false);
    // Os dois estados e os dois eventos continuaram sendo entregues.
    expect(falhar).toHaveBeenCalledTimes(4);
    fechar();
  });
});
