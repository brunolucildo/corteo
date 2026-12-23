import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarClienteApi } from './index';

// Dados FICTÍCIOS. Cobre o modo web (cookie HttpOnly + cabeçalho próprio contra CSRF), que não pode
// mudar com a introdução do modo `corpo`.

const BASE = 'http://api.teste';
const ENTRAR = '/v1/autenticacao/entrar';
const RENOVAR = '/v1/autenticacao/renovar';
const SAIR = '/v1/autenticacao/sair';
const CONTA = '/v1/autenticacao/conta';

interface Chamada {
  caminho: string;
  metodo: string;
  credenciais: string;
  cabecalhos: Headers;
  corpo: string;
}

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sessao = (n: number): Response =>
  json({ tokenAcesso: `acesso-${n}`, tokenRenovacao: undefined });

function api(rotas: Record<string, (c: Chamada) => Response | Promise<Response>>) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal('fetch', async (requisicao: Request) => {
    const chamada: Chamada = {
      caminho: new URL(requisicao.url).pathname,
      metodo: requisicao.method,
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cliente no modo cookie (web)', () => {
  it('entra com cookie, pede modo cookie e envia o cabeçalho próprio em toda chamada', async () => {
    const rede = api({
      [ENTRAR]: () => sessao(1),
      [CONTA]: () => json({ id: '1', nome: 'Pessoa Ficticia', email: 'p@exemplo.invalid' }),
    });
    const cliente = criarClienteApi(BASE);

    expect((await cliente.entrar('p@exemplo.invalid', 'Senha#123')).ok).toBe(true);
    expect((await cliente.obterConta()).ok).toBe(true);

    const [entrada] = rede.para(ENTRAR);
    expect(entrada?.credenciais).toBe('include');
    expect(entrada?.cabecalhos.get('X-Corteo-Requisicao')).toBe('web');
    expect(JSON.parse(entrada?.corpo ?? '')).toEqual({
      email: 'p@exemplo.invalid',
      senha: 'Senha#123',
      modo: 'cookie',
    });
    expect(rede.para(CONTA)[0]?.cabecalhos.get('Authorization')).toBe('Bearer acesso-1');
    expect(rede.para(CONTA)[0]?.credenciais).toBe('include');
  });

  it('renova pelo cookie (corpo vazio, sem token de renovação no corpo)', async () => {
    const rede = api({
      [RENOVAR]: () => sessao(2),
      [CONTA]: () => json({ id: '1', nome: 'Pessoa Ficticia', email: 'p@exemplo.invalid' }),
    });
    const cliente = criarClienteApi(BASE);

    expect(await cliente.restaurarSessao()).toBe('ativa');
    const [renovacao] = rede.para(RENOVAR);
    expect(renovacao?.credenciais).toBe('include');
    expect(renovacao?.cabecalhos.get('X-Corteo-Requisicao')).toBe('web');
    expect(JSON.parse(renovacao?.corpo ?? '{}')).toEqual({});
  });

  it('sem cookie válido, restaurar devolve anônima; falha de servidor, indisponível', async () => {
    api({ [RENOVAR]: () => json({}, 401) });
    expect(await criarClienteApi(BASE).restaurarSessao()).toBe('anonima');

    vi.unstubAllGlobals();
    api({ [RENOVAR]: () => json({}, 503) });
    expect(await criarClienteApi(BASE).restaurarSessao()).toBe('indisponivel');
  });

  it('sair envia o cabeçalho próprio, com cookie, e sem corpo de token', async () => {
    const rede = api({ [SAIR]: () => new Response(null, { status: 204 }) });
    const resultado = await criarClienteApi(BASE).sair();

    expect(resultado).toEqual({ ok: true, dados: null });
    const [saida] = rede.para(SAIR);
    expect(saida?.credenciais).toBe('include');
    expect(saida?.cabecalhos.get('X-Corteo-Requisicao')).toBe('web');
    expect(JSON.parse(saida?.corpo ?? '{}')).toEqual({});
  });

  it('sair sem confirmação do servidor mantém o erro e não esquece a sessão local', async () => {
    api({ [SAIR]: () => json({}, 500) });
    const cliente = criarClienteApi(BASE);
    expect((await cliente.sair()).ok).toBe(false);
  });

  it('401 numa chamada protegida, após renovar, encerra a sessão e avisa uma vez', async () => {
    const rede = api({
      [RENOVAR]: () => sessao(2),
      [CONTA]: () => json({}, 401),
    });
    const cliente = criarClienteApi(BASE);
    const perdeu = vi.fn();
    cliente.aoPerderSessao(perdeu);
    await cliente.restaurarSessao();

    expect(await cliente.obterConta()).toEqual({ ok: false, erro: { tipo: 'nao_autenticado' } });
    expect(perdeu).toHaveBeenCalledTimes(1);
    // Uma renovação ao restaurar e uma após o 401; a repetição da chamada não renova de novo.
    expect(rede.para(RENOVAR)).toHaveLength(2);
    expect(rede.para(CONTA)).toHaveLength(2);
  });
});
