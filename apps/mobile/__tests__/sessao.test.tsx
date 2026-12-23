import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import {
  abrirApp as abrir,
  cofreFalho,
  entrar as preencherEEntrar,
  guardado,
  json,
  semRede,
  simularApi,
  tocar,
} from './apoio';

beforeEach(() => {
  guardado.clear();
  cofreFalho.ler = false;
  cofreFalho.apagar = false;
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('tela de login', () => {
  it('aparece sem sessão e mostra a saúde obtida da API', async () => {
    const chamadas = simularApi();
    await abrir();

    expect(await screen.findByText('Servidor: API ok, banco ok.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy();
    expect(chamadas.map((c) => c.caminho)).toEqual(['/v1/saude']);
  });

  it('mostra o banco indisponível', async () => {
    simularApi({
      '/v1/saude': () => json({ componentes: { api: 'ok', banco: 'indisponivel' } }, 503),
    });
    await abrir();
    expect(await screen.findByText('Servidor com problema: banco indisponivel.')).toBeTruthy();
  });

  it('sem rede, oferece tentar novamente', async () => {
    simularApi({ '/v1/saude': semRede });
    await abrir();
    expect(await screen.findByText('Sem conexão com o servidor.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
  });

  it('não envia com campos vazios', async () => {
    const chamadas = simularApi();
    await abrir();
    await fireEvent.press(await screen.findByRole('button', { name: 'Entrar' }));

    expect(screen.getByText('Informe o e-mail.')).toBeTruthy();
    expect(screen.getByText('Informe a senha.')).toBeTruthy();
    expect(chamadas.some((c) => c.caminho === '/v1/autenticacao/entrar')).toBe(false);
  });
});

describe('sessão', () => {
  it('login válido leva ao início e guarda só o refresh', async () => {
    simularApi();
    await abrir();
    await preencherEEntrar();

    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
    expect(guardado.get('corteo.renovacao')).toBe('refresh-1');
  });

  it.each([
    [401, {}, 'E-mail ou senha incorretos.'],
    [429, { 'Retry-After': '900' }, 'Muitas tentativas. Tente novamente em 15 minutos.'],
  ])('status %i mostra a mensagem e mantém o digitado', async (status, cabecalhos, mensagem) => {
    simularApi({ '/v1/autenticacao/entrar': () => json({}, status, cabecalhos) });
    await abrir();
    await preencherEEntrar();

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.getByLabelText('E-mail').props.value).toBe('pessoa@exemplo.invalid');
    expect(guardado.size).toBe(0);
  });

  it('continua logado ao remontar o app', async () => {
    simularApi();
    const primeiro = await abrir();
    await preencherEEntrar();
    await screen.findByText('Barbearia Aurora');
    await primeiro.unmount();

    const chamadas = simularApi();
    await abrir();

    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
    expect(chamadas.map((c) => c.caminho)).toContain('/v1/autenticacao/renovar');
    expect(guardado.get('corteo.renovacao')).toBe('refresh-2');
  });

  it('refresh recusado ao abrir leva ao login e apaga o token', async () => {
    guardado.set('corteo.renovacao', 'refresh-velho');
    simularApi({ '/v1/autenticacao/renovar': () => json({}, 401) });
    await abrir();

    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
    expect(guardado.size).toBe(0);
  });

  it('sem rede ao abrir, preserva o token e permite tentar novamente', async () => {
    guardado.set('corteo.renovacao', 'refresh-1');
    simularApi({ '/v1/autenticacao/renovar': semRede });
    await abrir();
    const tentar = await screen.findByRole('button', { name: 'Tentar novamente' });
    expect([...guardado.values()]).toEqual(['refresh-1']);

    simularApi();
    await act(async () => {
      await fireEvent.press(tentar);
    });
    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
  });

  it('sessão perdida durante o uso leva ao login com aviso', async () => {
    simularApi({
      'GET /v1/vinculos': () => json({}, 401),
      '/v1/autenticacao/renovar': () => json({}, 401),
    });
    await abrir();
    await preencherEEntrar();

    expect(await screen.findByText('Sua sessão terminou. Entre novamente.')).toBeTruthy();
    expect(guardado.size).toBe(0);
  });

  it('sair remove o token e volta ao login', async () => {
    const chamadas = simularApi();
    await abrir();
    await preencherEEntrar();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sair' }));

    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
    expect(guardado.size).toBe(0);
    expect(chamadas.map((c) => c.caminho)).toContain('/v1/autenticacao/sair');
  });

  it('sair sem rede remove o token e avisa', async () => {
    simularApi({ '/v1/autenticacao/sair': semRede });
    await abrir();
    await preencherEEntrar();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sair' }));

    expect(
      await screen.findByText(
        'Você saiu deste aparelho, mas não foi possível encerrar a sessão no servidor.',
      ),
    ).toBeTruthy();
    expect(guardado.size).toBe(0);
  });
});

describe('cofre com falha', () => {
  it('sem conseguir ler ao abrir, permite sair e avisa sobre o servidor', async () => {
    guardado.set('corteo.renovacao', 'refresh-1');
    cofreFalho.ler = true;
    const chamadas = simularApi();
    await abrir();
    expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
    await tocar('Sair');

    expect(
      await screen.findByText(
        'Você saiu deste aparelho, mas não foi possível encerrar a sessão no servidor.',
      ),
    ).toBeTruthy();
    expect(guardado.size).toBe(0);
    expect(chamadas.some((c) => c.caminho === '/v1/autenticacao/sair')).toBe(false);
  });

  it('sem apagar nem encerrar no servidor, não afirma que saiu do aparelho', async () => {
    simularApi({ '/v1/autenticacao/sair': semRede });
    await abrir();
    await preencherEEntrar();
    await screen.findByText('Barbearia Aurora');
    cofreFalho.apagar = true;
    await tocar('Sair');

    expect(await screen.findByText(/Não foi possível sair completamente/)).toBeTruthy();
    expect(screen.queryByText(/Você saiu deste aparelho/)).toBeNull();
  });
});
