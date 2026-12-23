import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import {
  abrirApp,
  entrar,
  EMAIL,
  guardado,
  preencher,
  SENHA,
  simularApi,
  tocar,
  vinculos,
} from './apoio';

// Dados FICTÍCIOS. Dois toques seguidos no botão de envio não podem gerar dois envios.

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

const contar = (chamadas: { metodo: string; caminho: string }[], caminho: string) =>
  chamadas.filter((c) => c.metodo === 'POST' && c.caminho === caminho).length;

describe('dois toques seguidos no envio', () => {
  it('entrar: dois toques em sequência geram uma só chamada de login', async () => {
    const chamadas = simularApi();
    await abrirApp();
    await preencher('E-mail', EMAIL);
    await preencher('Senha', SENHA);
    const botao = await screen.findByRole('button', { name: 'Entrar' });

    await fireEvent.press(botao);
    await fireEvent.press(botao);

    expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
    expect(contar(chamadas, '/v1/autenticacao/entrar')).toBe(1);
  });

  it('entrar: dois toques no mesmo ciclo de atualização geram uma só chamada de login', async () => {
    const chamadas = simularApi();
    await abrirApp();
    await preencher('E-mail', EMAIL);
    await preencher('Senha', SENHA);
    const botao = await screen.findByRole('button', { name: 'Entrar' });

    // Sem liberar a tela entre os dois toques: a guarda por estado ainda não viu `enviando`.
    await act(async () => {
      fireEvent.press(botao);
      fireEvent.press(botao);
    });
    await screen.findByText('Barbearia Aurora');

    expect(contar(chamadas, '/v1/autenticacao/entrar')).toBe(1);
  });

  it('cadastro: dois toques em sequência geram um só envio', async () => {
    const chamadas = simularApi({ 'GET /v1/vinculos': vinculos() });
    await abrirApp();
    await tocar('Criar conta');
    await preencher('Nome', 'Pessoa Ficticia');
    await preencher('E-mail', EMAIL);
    await preencher('Senha', SENHA);
    for (const caixa of screen.getAllByRole('checkbox')) await fireEvent.press(caixa);
    const botao = await screen.findByRole('button', { name: 'Criar conta' });

    await fireEvent.press(botao);
    await fireEvent.press(botao);
    await screen.findByText('Informe o código da sua barbearia');

    expect(contar(chamadas, '/v1/autenticacao/cadastro')).toBe(1);
  });

  it('cadastro: dois toques no mesmo ciclo de atualização geram um só envio', async () => {
    const chamadas = simularApi({ 'GET /v1/vinculos': vinculos() });
    await abrirApp();
    await tocar('Criar conta');
    await preencher('Nome', 'Pessoa Ficticia');
    await preencher('E-mail', EMAIL);
    await preencher('Senha', SENHA);
    for (const caixa of screen.getAllByRole('checkbox')) await fireEvent.press(caixa);
    const botao = await screen.findByRole('button', { name: 'Criar conta' });

    await act(async () => {
      fireEvent.press(botao);
      fireEvent.press(botao);
    });
    await screen.findByText('Informe o código da sua barbearia');

    expect(contar(chamadas, '/v1/autenticacao/cadastro')).toBe(1);
  });

  it('código: dois toques em sequência geram um só envio', async () => {
    const chamadas = simularApi({
      'GET /v1/vinculos': vinculos(),
      'POST /v1/vinculos': () =>
        new Response(
          JSON.stringify({
            barbeariaId: 'b-1',
            barbeariaNome: 'Barbearia Aurora',
            papel: 'cliente',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    await abrirApp();
    await entrar();
    await preencher('Código da barbearia', 'AURORA12');
    const botao = await screen.findByRole('button', { name: 'Entrar na barbearia' });

    await fireEvent.press(botao);
    await fireEvent.press(botao);
    await screen.findByText('Barbearia Aurora');

    expect(contar(chamadas, '/v1/vinculos')).toBe(1);
  });
});
