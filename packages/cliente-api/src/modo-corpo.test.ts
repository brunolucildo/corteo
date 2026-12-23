import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarClienteApi, type ArmazenamentoRenovacao } from './index';

const BASE = 'http://api.teste';

interface Chamada {
  caminho: string;
  metodo: string;
  cabecalhos: Headers;
  credenciais: string;
  corpo: string;
}

type Resposta = (chamada: Chamada) => Response | Promise<Response>;

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sessao = (n: number): Response =>
  json({ tokenAcesso: `acesso-${n}`, tokenRenovacao: `refresh-${n}` });
const conta = (): Response =>
  json({ id: '1', nome: 'Pessoa Ficticia', email: 'p@exemplo.invalid' });
const semCorpo = (): Response => new Response(null, { status: 204 });
const semRede: Resposta = () => Promise.reject(new TypeError('sem rede'));

/** Armazenamento em memória que registra a ordem das operações. */
function armazenamento(inicial: string | null, eventos: string[] = []) {
  const estado = { valor: inicial };
  const porta: ArmazenamentoRenovacao = {
    ler: async () => estado.valor,
    gravar: async (token) => {
      eventos.push(`gravar:${token}`);
      estado.valor = token;
    },
    apagar: async () => {
      eventos.push('apagar');
      estado.valor = null;
    },
  };
  return { porta, estado, eventos };
}

function api(rotas: Record<string, Resposta>) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal('fetch', async (requisicao: Request) => {
    const chamada: Chamada = {
      caminho: new URL(requisicao.url).pathname,
      metodo: requisicao.method,
      cabecalhos: requisicao.headers,
      credenciais: requisicao.credentials,
      corpo: await requisicao.clone().text(),
    };
    chamadas.push(chamada);
    const rota = rotas[chamada.caminho];
    if (!rota) throw new Error(`rota inesperada: ${chamada.caminho}`);
    return rota(chamada);
  });
  return {
    chamadas,
    para: (caminho: string) => chamadas.filter((c) => c.caminho === caminho),
  };
}

const ENTRAR = '/v1/autenticacao/entrar';
const RENOVAR = '/v1/autenticacao/renovar';
const SAIR = '/v1/autenticacao/sair';
const CONTA = '/v1/autenticacao/conta';

const criar = (porta: ArmazenamentoRenovacao) =>
  criarClienteApi(BASE, {
    modo: 'corpo',
    armazenamento: porta,
    cabecalhos: { 'User-Agent': 'Corteo (Android)' },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('cliente no modo corpo', () => {
  it('entra sem cookie nem CSRF e guarda só o refresh', async () => {
    const rede = api({ [ENTRAR]: () => sessao(1) });
    const local = armazenamento(null);
    const resultado = await criar(local.porta).entrar('p@exemplo.invalid', 'Senha#123');

    expect(resultado.ok).toBe(true);
    expect(local.estado.valor).toBe('refresh-1');
    const [chamada] = rede.chamadas;
    expect(chamada?.credenciais).toBe('omit');
    expect(chamada?.cabecalhos.has('X-Corteo-Requisicao')).toBe(false);
    expect(chamada?.cabecalhos.get('User-Agent')).toBe('Corteo (Android)');
    expect(JSON.parse(chamada?.corpo ?? '')).toMatchObject({ modo: 'corpo' });
  });

  it('várias chamadas simultâneas geram uma renovação, gravada antes de liberá-las', async () => {
    const eventos: string[] = [];
    const rede = api({
      [RENOVAR]: () => sessao(2),
      [CONTA]: () => {
        eventos.push('conta');
        return conta();
      },
    });
    const local = armazenamento('refresh-1', eventos);
    const cliente = criar(local.porta);

    const resultados = await Promise.all([
      cliente.obterConta(),
      cliente.obterConta(),
      cliente.obterConta(),
    ]);

    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(rede.para(RENOVAR)).toHaveLength(1);
    expect(eventos[0]).toBe('gravar:refresh-2');
    expect(rede.para(CONTA)[0]?.cabecalhos.get('Authorization')).toBe('Bearer acesso-2');
  });

  it('refresh recusado apaga o guardado e avisa a perda da sessão', async () => {
    api({ [RENOVAR]: () => json({}, 401) });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);
    const perdeu = vi.fn();
    cliente.aoPerderSessao(perdeu);

    const resultado = await cliente.obterConta();

    expect(resultado).toEqual({ ok: false, erro: { tipo: 'nao_autenticado' } });
    expect(local.estado.valor).toBeNull();
    expect(perdeu).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['falha de rede', semRede],
    ['erro 503', () => json({}, 503)],
  ])('%s na renovação preserva o refresh e não a repete', async (_nome, resposta) => {
    const rede = api({ [RENOVAR]: resposta });
    const local = armazenamento('refresh-1');

    expect(await criar(local.porta).restaurarSessao()).toBe('indisponivel');
    expect(local.estado.valor).toBe('refresh-1');
    expect(rede.para(RENOVAR)).toHaveLength(1);
  });

  it('sem refresh guardado, é anônima sem chamar a API', async () => {
    const rede = api({});
    expect(await criar(armazenamento(null).porta).restaurarSessao()).toBe('anonima');
    expect(rede.chamadas).toHaveLength(0);
  });

  it('se a gravação falha, usa o novo em memória e não deixa o antigo guardado', async () => {
    let acessos = 0;
    const rede = api({
      [RENOVAR]: () => sessao(2),
      [CONTA]: () => (++acessos === 2 ? json({}, 401) : conta()),
    });
    const local = armazenamento('refresh-1');
    local.porta.gravar = async () => {
      throw new Error('cofre indisponível');
    };
    const cliente = criar(local.porta);

    await cliente.obterConta();
    await cliente.obterConta();

    expect(local.estado.valor).toBeNull();
    expect(rede.para(RENOVAR).map((c) => JSON.parse(c.corpo).tokenRenovacao)).toEqual([
      'refresh-1',
      'refresh-2',
    ]);
  });

  it('sair durante uma renovação não deixa o token ser regravado', async () => {
    let liberar: (resposta: Response) => void = () => {};
    const rede = api({
      [RENOVAR]: () => new Promise<Response>((resolver) => (liberar = resolver)),
      [SAIR]: semCorpo,
    });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);

    const renovando = cliente.restaurarSessao();
    await vi.waitFor(() => expect(rede.para(RENOVAR)).toHaveLength(1));
    const saindo = cliente.sair();
    liberar(sessao(2));

    await renovando;
    expect((await saindo).ok).toBe(true);
    expect(local.estado.valor).toBeNull();
    expect(local.eventos).toEqual(['gravar:refresh-2', 'apagar']);
    expect(JSON.parse(rede.para(SAIR)[0]?.corpo ?? '')).toEqual({ tokenRenovacao: 'refresh-2' });
    expect(await cliente.restaurarSessao()).toBe('anonima');
  });

  it('sair sem rede apaga o token local e devolve o erro', async () => {
    api({ [SAIR]: semRede });
    const local = armazenamento('refresh-1');

    const resultado = await criar(local.porta).sair();

    expect(resultado).toEqual({ ok: false, erro: { tipo: 'indisponivel' } });
    expect(local.estado.valor).toBeNull();
  });

  it('envia a barbearia escolhida em X-Barbearia, e a troca muda a chamada seguinte', async () => {
    const rede = api({
      [RENOVAR]: () => sessao(2),
      '/v1/servicos': () => json({ itens: [] }),
    });
    const cliente = criar(armazenamento('refresh-1').porta);

    await cliente.listarServicos('barbearia-a', { tamanho: 1 });
    await cliente.listarServicos('barbearia-b', { tamanho: 1 });

    expect(rede.para('/v1/servicos').map((c) => c.cabecalhos.get('X-Barbearia'))).toEqual([
      'barbearia-a',
      'barbearia-b',
    ]);
  });

  it('sair sem conseguir ler o cofre apaga, mas não confirma o servidor', async () => {
    const rede = api({});
    const local = armazenamento('refresh-1');
    local.porta.ler = async () => {
      throw new Error('cofre indisponível');
    };

    expect(await criar(local.porta).sair()).toEqual({ ok: false, erro: { tipo: 'indisponivel' } });
    expect(local.estado.valor).toBeNull();
    expect(rede.chamadas).toHaveLength(0);
  });

  it.each([
    ['o servidor falha', semRede, false],
    ['o servidor confirma', semCorpo, true],
  ])('sair sem conseguir apagar, quando %s', async (_nome, resposta, ok) => {
    api({ [SAIR]: resposta });
    const local = armazenamento('refresh-1');
    local.porta.apagar = async () => {
      throw new Error('cofre indisponível');
    };

    const resultado = await criar(local.porta).sair();

    expect(resultado.ok).toBe(ok);
    expect(resultado).toEqual(
      ok
        ? { ok: true, dados: null }
        : { ok: false, erro: { tipo: 'indisponivel' }, tokenNoAparelho: true },
    );
  });

  it('repete GET uma vez em falha de rede', async () => {
    let tentativas = 0;
    const rede = api({
      [RENOVAR]: () => sessao(2),
      [CONTA]: (c) => (++tentativas === 1 ? semRede(c) : conta()),
    });

    expect((await criar(armazenamento('refresh-1').porta).obterConta()).ok).toBe(true);
    expect(rede.para(CONTA)).toHaveLength(2);
  });

  it('interrompe a chamada que passa do tempo limite', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      (_requisicao: Request, opcoes: { signal: AbortSignal }) =>
        new Promise<Response>((_resolver, rejeitar) => {
          opcoes.signal.addEventListener('abort', () => rejeitar(new Error('abortada')));
        }),
    );
    const promessa = criar(armazenamento(null).porta).entrar('p@exemplo.invalid', 'Senha#123');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await promessa).toEqual({ ok: false, erro: { tipo: 'indisponivel' } });
  });
});

describe('401 mesmo depois de renovar', () => {
  it('apaga o refresh guardado, e a próxima abertura não renova sozinha', async () => {
    const rede = api({ [RENOVAR]: () => sessao(2), [CONTA]: () => json({}, 401) });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);
    const perdeu = vi.fn();
    cliente.aoPerderSessao(perdeu);

    const resultado = await cliente.obterConta();

    expect(resultado).toEqual({ ok: false, erro: { tipo: 'nao_autenticado' } });
    expect(perdeu).toHaveBeenCalledTimes(1);
    expect(local.estado.valor).toBeNull();
    const renovacoes = rede.para(RENOVAR).length;
    expect(await criar(local.porta).restaurarSessao()).toBe('anonima');
    expect(rede.para(RENOVAR)).toHaveLength(renovacoes);
  });
});
