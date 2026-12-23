import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarClienteApi, type ArmazenamentoRenovacao } from './index';

// Lacunas do modo `corpo` não cobertas por modo-corpo.test.ts. Dados FICTÍCIOS.

const BASE = 'http://api.teste';
const ENTRAR = '/v1/autenticacao/entrar';
const RENOVAR = '/v1/autenticacao/renovar';
const SAIR = '/v1/autenticacao/sair';
const CONTA = '/v1/autenticacao/conta';

interface Chamada {
  caminho: string;
  credenciais: string;
  cabecalhos: Headers;
  corpo: string;
}

type Resposta = (chamada: Chamada) => Response | Promise<Response>;

const json = (corpo: unknown, status = 200): Response =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const sessao = (n: number): Response =>
  json({ tokenAcesso: `acesso-${n}`, tokenRenovacao: `refresh-${n}` });
const conta = (): Response =>
  json({ id: '1', nome: 'Pessoa Ficticia', email: 'p@exemplo.invalid' });

function armazenamento(inicial: string | null) {
  const estado = { valor: inicial, apagou: 0 };
  const porta: ArmazenamentoRenovacao = {
    ler: async () => estado.valor,
    gravar: async (token) => {
      estado.valor = token;
    },
    apagar: async () => {
      estado.apagou += 1;
      estado.valor = null;
    },
  };
  return { porta, estado };
}

function api(rotas: Record<string, Resposta>) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal('fetch', async (requisicao: Request) => {
    const chamada: Chamada = {
      caminho: new URL(requisicao.url).pathname,
      credenciais: requisicao.credentials,
      cabecalhos: requisicao.headers,
      corpo: await requisicao.clone().text(),
    };
    chamadas.push(chamada);
    const rota = rotas[chamada.caminho];
    if (!rota) throw new Error(`rota inesperada: ${chamada.caminho}`);
    return rota(chamada);
  });
  return { chamadas, para: (c: string) => chamadas.filter((x) => x.caminho === c) };
}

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

describe('cliente no modo corpo: lacunas', () => {
  it('toda chamada sai sem credenciais, sem cookie próprio da web e com o User-Agent', async () => {
    const rede = api({
      [ENTRAR]: () => sessao(1),
      [RENOVAR]: () => sessao(2),
      [CONTA]: conta,
      [SAIR]: () => new Response(null, { status: 204 }),
    });
    const cliente = criar(armazenamento(null).porta);

    await cliente.entrar('p@exemplo.invalid', 'Senha#123');
    await cliente.obterConta();
    await cliente.sair();

    expect(rede.chamadas.length).toBeGreaterThanOrEqual(3);
    for (const c of rede.chamadas) {
      expect(c.credenciais).toBe('omit');
      expect(c.cabecalhos.has('X-Corteo-Requisicao')).toBe(false);
      expect(c.cabecalhos.get('User-Agent')).toBe('Corteo (Android)');
    }
  });

  it('dentro de uma chamada protegida, 503 na renovação preserva o refresh e não repete a renovação', async () => {
    const rede = api({ [RENOVAR]: () => json({}, 503), [CONTA]: () => json({}, 401) });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);

    const resultado = await cliente.obterConta();

    expect(resultado).toEqual({ ok: false, erro: { tipo: 'indisponivel' } });
    expect(local.estado.valor).toBe('refresh-1');
    expect(local.estado.apagou).toBe(0);
    expect(rede.para(RENOVAR)).toHaveLength(1);
    expect(rede.para(CONTA)).toHaveLength(0);
  });

  it('dentro de uma chamada protegida, o refresh recusado apaga o guardado e não repete a renovação', async () => {
    const rede = api({ [RENOVAR]: () => json({}, 401) });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);

    expect(await cliente.obterConta()).toEqual({
      ok: false,
      erro: { tipo: 'nao_autenticado' },
    });
    expect(local.estado.valor).toBeNull();
    expect(rede.para(RENOVAR)).toHaveLength(1);
  });

  it('401 numa chamada protegida, após uma renovação bem-sucedida, repete a chamada só uma vez', async () => {
    const rede = api({ [RENOVAR]: () => sessao(2), [CONTA]: () => json({}, 401) });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);

    expect(await cliente.obterConta()).toEqual({
      ok: false,
      erro: { tipo: 'nao_autenticado' },
    });
    // Uma renovação para a primeira tentativa (sem acesso) e uma após o 401; a repetição não renova.
    expect(rede.para(RENOVAR)).toHaveLength(2);
    expect(rede.para(CONTA)).toHaveLength(2);
  });

  it('entrar sem refresh na resposta do modo corpo falha como indisponível e não guarda nada', async () => {
    api({ [ENTRAR]: () => json({ tokenAcesso: 'acesso-1' }) });
    const local = armazenamento(null);

    expect(await criar(local.porta).entrar('p@exemplo.invalid', 'Senha#123')).toEqual({
      ok: false,
      erro: { tipo: 'indisponivel' },
    });
    expect(local.estado.valor).toBeNull();
  });

  it('entrar de novo depois de sair volta a funcionar (a saída não fica travada)', async () => {
    const rede = api({
      [ENTRAR]: () => sessao(3),
      [SAIR]: () => new Response(null, { status: 204 }),
      [CONTA]: conta,
    });
    const local = armazenamento('refresh-1');
    const cliente = criar(local.porta);

    await cliente.sair();
    expect((await cliente.entrar('p@exemplo.invalid', 'Senha#123')).ok).toBe(true);
    expect((await cliente.obterConta()).ok).toBe(true);

    expect(local.estado.valor).toBe('refresh-3');
    expect(rede.para(CONTA)[0]?.cabecalhos.get('Authorization')).toBe('Bearer acesso-3');
  });

  it('falha de gravação no entrar não impede o uso nesta sessão e deixa nada guardado', async () => {
    api({ [ENTRAR]: () => sessao(1), [CONTA]: conta });
    const local = armazenamento(null);
    local.porta.gravar = async () => {
      throw new Error('cofre indisponível');
    };
    const cliente = criar(local.porta);

    expect((await cliente.entrar('p@exemplo.invalid', 'Senha#123')).ok).toBe(true);
    expect((await cliente.obterConta()).ok).toBe(true);
    expect(local.estado.apagou).toBe(1);
    expect(local.estado.valor).toBeNull();
  });

  it('a renovação tem tempo limite maior (30 s): não corta em 10 s, corta em 30 s', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      (_requisicao: Request, opcoes: { signal: AbortSignal }) =>
        new Promise<Response>((_resolver, rejeitar) => {
          opcoes.signal.addEventListener('abort', () => rejeitar(new Error('abortada')));
        }),
    );
    const local = armazenamento('refresh-1');
    const restaurando = criar(local.porta).restaurarSessao();

    await vi.advanceTimersByTimeAsync(11_000);
    let fechada = false;
    void restaurando.then(() => {
      fechada = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(fechada).toBe(false);

    await vi.advanceTimersByTimeAsync(20_000);
    expect(await restaurando).toBe('indisponivel');
    expect(local.estado.valor).toBe('refresh-1');
  });

  it('a renovação só é repetida para GET: um POST de renovação em falha de rede não é reenviado', async () => {
    const rede = api({
      [RENOVAR]: () => {
        throw new TypeError('sem rede');
      },
    });
    const local = armazenamento('refresh-1');

    expect(await criar(local.porta).restaurarSessao()).toBe('indisponivel');
    expect(rede.para(RENOVAR)).toHaveLength(1);
    expect(local.estado.valor).toBe('refresh-1');
  });
});
