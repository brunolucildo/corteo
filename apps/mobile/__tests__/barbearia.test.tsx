import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen } from 'expo-router/testing-library';
import {
  abrirApp,
  AURORA,
  BRISA,
  entrar,
  guardado,
  json,
  preencher,
  type Rota,
  semRede,
  simularApi,
  tocar,
  vinculos,
} from './apoio';

const CODIGO = 'Código da barbearia';
const CHAVE = 'corteo.barbearia';

async function informarCodigo() {
  await preencher(CODIGO, 'AURORA12');
  await tocar('Entrar na barbearia');
}

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('entrada por código', () => {
  it('sem vínculo, pede o código e com um válido mostra barbearia e papel', async () => {
    const chamadas = simularApi({
      'GET /v1/vinculos': vinculos(),
      'POST /v1/vinculos': () => json(AURORA, 201),
    });
    await abrirApp();
    await entrar();
    expect(await screen.findByText('Informe o código da sua barbearia')).toBeTruthy();

    await informarCodigo();

    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
    expect(screen.getByText('Seu papel: Cliente')).toBeTruthy();
    const envio = chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/v1/vinculos');
    expect(JSON.parse(envio?.corpo ?? '')).toEqual({ codigo: 'AURORA12' });
  });

  it.each<[number, Record<string, string>, string]>([
    [404, {}, 'Barbearia não encontrada. Confira o código.'],
    [429, { 'Retry-After': '60' }, 'Muitas tentativas. Tente novamente em 1 minuto.'],
  ])('status %i mostra a mensagem e mantém o código', async (status, cabecalhos, mensagem) => {
    simularApi({
      'GET /v1/vinculos': vinculos(),
      'POST /v1/vinculos': () => json({}, status, cabecalhos),
    });
    await abrirApp();
    await entrar();
    await informarCodigo();

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.getByLabelText(CODIGO).props.value).toBe('AURORA12');
  });

  it('não envia código vazio', async () => {
    const chamadas = simularApi({ 'GET /v1/vinculos': vinculos() });
    await abrirApp();
    await entrar();
    await tocar('Entrar na barbearia');

    expect(screen.getByText('Informe o código da barbearia.')).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === 'POST' && c.caminho === '/v1/vinculos')).toBe(false);
  });

  it('409 recarrega os vínculos', async () => {
    let consultas = 0;
    simularApi({
      'GET /v1/vinculos': () => json({ itens: consultas++ === 0 ? [] : [AURORA] }),
      'POST /v1/vinculos': () => json({}, 409),
    });
    await abrirApp();
    await entrar();
    await informarCodigo();

    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
    expect(screen.getByText(/já tem vínculo com esta barbearia/)).toBeTruthy();
  });

  it('falha ao carregar os vínculos permite tentar novamente', async () => {
    simularApi({ 'GET /v1/vinculos': semRede });
    await abrirApp();
    await entrar();
    expect(await screen.findByText('Não foi possível carregar suas barbearias.')).toBeTruthy();

    simularApi();
    await tocar('Tentar novamente');
    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
  });
});

describe('barbearia ativa', () => {
  const confirmacoes = (chamadas: { caminho: string; barbearia: string | null }[]) =>
    chamadas.filter((c) => c.caminho === '/v1/servicos').map((c) => c.barbearia);

  it('com um vínculo é automática e o acesso é confirmado com X-Barbearia', async () => {
    const chamadas = simularApi();
    await abrirApp();
    await entrar();

    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
    expect(confirmacoes(chamadas)).toEqual(['b-1']);
    expect(guardado.get(CHAVE)).toBe('b-1');
  });

  it('com dois pede escolha, e a troca muda a tela e o cabeçalho', async () => {
    const chamadas = simularApi({ 'GET /v1/vinculos': vinculos(AURORA, BRISA) });
    await abrirApp();
    await entrar();
    await tocar('Escolher Barbearia Aurora');
    expect(await screen.findByText('Seu papel: Cliente')).toBeTruthy();

    await tocar('Trocar de barbearia');
    await tocar('Escolher Barbearia Brisa');

    expect(await screen.findByText('Seu papel: Barbeiro')).toBeTruthy();
    expect(confirmacoes(chamadas)).toEqual(['b-1', 'b-2']);
    expect(guardado.get(CHAVE)).toBe('b-2');
  });

  it('entra em outra barbearia e passa a usá-la', async () => {
    simularApi({ 'POST /v1/vinculos': () => json(BRISA, 201) });
    await abrirApp();
    await entrar();
    await screen.findByText('Barbearia Aurora');
    await tocar('Trocar de barbearia');
    await tocar('Entrar em outra barbearia');
    await informarCodigo();

    expect(await screen.findByText('Barbearia Brisa')).toBeTruthy();
    expect(guardado.get(CHAVE)).toBe('b-2');
  });

  it.each([
    ['guardada válida é reaberta', 'b-2', 'Barbearia Brisa'],
    ['guardada inválida pede escolha', 'b-9', 'Escolha a barbearia que você quer usar.'],
  ])('%s', async (_nome, id, esperado) => {
    guardado.set('corteo.renovacao', 'refresh-1');
    guardado.set(CHAVE, id);
    simularApi({ 'GET /v1/vinculos': vinculos(AURORA, BRISA) });
    await abrirApp();

    expect(await screen.findByText(esperado)).toBeTruthy();
  });

  it('403 na confirmação recarrega os vínculos e avisa', async () => {
    let consultas = 0;
    simularApi({
      'GET /v1/vinculos': () => json({ itens: consultas++ === 0 ? [AURORA] : [] }),
      '/v1/servicos': () => json({}, 403),
    });
    await abrirApp();
    await entrar();

    expect(await screen.findByText('Informe o código da sua barbearia')).toBeTruthy();
    expect(screen.getByText('Seu acesso a essa barbearia mudou.')).toBeTruthy();
    expect(guardado.has(CHAVE)).toBe(false);
  });

  it('descarta o 403 atrasado da barbearia que já não é a ativa', async () => {
    let liberar: (resposta: Response) => void = () => {};
    let consultas = 0;
    simularApi({
      'GET /v1/vinculos': vinculos(AURORA, BRISA),
      '/v1/servicos': () =>
        consultas++ === 0
          ? new Promise<Response>((resolver) => (liberar = resolver))
          : json({ itens: [] }),
    });
    await abrirApp();
    await entrar();
    await tocar('Escolher Barbearia Aurora');
    await tocar('Trocar de barbearia');
    await tocar('Escolher Barbearia Brisa');
    await screen.findByText('Seu papel: Barbeiro');

    await act(async () => {
      liberar(json({}, 403));
    });

    expect(screen.queryByText('Seu acesso a essa barbearia mudou.')).toBeNull();
  });

  it('sem rede na confirmação, mantém a barbearia e permite repetir', async () => {
    simularApi({ '/v1/servicos': semRede });
    await abrirApp();
    await entrar();
    expect(await screen.findByText('Não foi possível confirmar seu acesso.')).toBeTruthy();
    expect(screen.getByText('Barbearia Aurora')).toBeTruthy();

    const chamadas = simularApi();
    await tocar('Tentar novamente');
    await screen.findByText('Barbearia Aurora');
    expect(confirmacoes(chamadas)).toEqual(['b-1']);
    expect(screen.queryByText('Não foi possível confirmar seu acesso.')).toBeNull();
  });

  it.each<[string, Rota]>([
    ['sair', () => new Response(null, { status: 204 })],
    ['sair sem rede', semRede],
  ])('%s apaga a barbearia guardada', async (_nome, rota) => {
    simularApi({ '/v1/autenticacao/sair': rota });
    await abrirApp();
    await entrar();
    await screen.findByText('Barbearia Aurora');
    await tocar('Sair');

    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
    expect(guardado.size).toBe(0);
  });
});

describe('início por papel', () => {
  it.each([
    ['cliente', 'Seu papel: Cliente'],
    ['barbeiro', 'Seu papel: Barbeiro'],
  ])('%s vê o nome da barbearia e o papel', async (papel, texto) => {
    simularApi({ 'GET /v1/vinculos': vinculos({ ...AURORA, papel }) });
    await abrirApp();
    await entrar();

    expect(await screen.findByText(texto)).toBeTruthy();
    expect(screen.queryByText(/use a versão web/)).toBeNull();
  });

  it('administrador é orientado a usar a web, podendo trocar e sair', async () => {
    simularApi({ 'GET /v1/vinculos': vinculos({ ...AURORA, papel: 'administrador' }) });
    await abrirApp();
    await entrar();

    expect(await screen.findByText(/use a versão web/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar de barbearia' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeTruthy();
  });
});
