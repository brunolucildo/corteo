import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import {
  abrirApp,
  AURORA,
  entrar,
  guardado,
  json,
  semRede,
  simularApi,
  tocar,
  vinculos,
} from './apoio';

// Dados FICTÍCIOS. Rótulo de acessibilidade e alvo de toque (48 dp) nas telas de estado e de papel
// que `acessibilidade.test.tsx` não visita.

type Elemento = ReturnType<typeof screen.getByRole>;

function conferirBotoes() {
  const botoes: Elemento[] = screen.queryAllByRole('button');
  expect(botoes.length).toBeGreaterThan(0);
  for (const botao of botoes) {
    expect(botao.props.accessibilityLabel).toBeTruthy();
    const estilo = StyleSheet.flatten(botao.props.style) as { minHeight?: number };
    expect(estilo.minHeight).toBeGreaterThanOrEqual(48);
  }
}

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('acessibilidade nos estados e papéis', () => {
  it('início de administrador: orientação para a web, com controles rotulados', async () => {
    simularApi({ 'GET /v1/vinculos': vinculos({ ...AURORA, papel: 'administrador' }) });
    await abrirApp();
    await entrar();
    await screen.findByText(/use a versão web/);

    conferirBotoes();
  });

  it('falha ao carregar barbearias: mensagem e "Tentar novamente" rotulados', async () => {
    simularApi({ 'GET /v1/vinculos': semRede });
    await abrirApp();
    await entrar();
    await screen.findByText('Não foi possível carregar suas barbearias.');

    conferirBotoes();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
  });

  it('sessão perdida volta ao login com aviso e controles rotulados', async () => {
    simularApi({
      'GET /v1/vinculos': () => json({}, 401),
      '/v1/autenticacao/renovar': () => json({}, 401),
    });
    await abrirApp();
    await entrar();
    await screen.findByText('Sua sessão terminou. Entre novamente.');

    conferirBotoes();
    expect(screen.getByLabelText('E-mail')).toBeTruthy();
    expect(screen.getByLabelText('Senha')).toBeTruthy();
  });

  it('barbeiro no início: "Sair" rotulado e com área de toque mínima', async () => {
    simularApi({ 'GET /v1/vinculos': vinculos({ ...AURORA, papel: 'barbeiro' }) });
    await abrirApp();
    await entrar();
    await screen.findByText('Seu papel: Barbeiro');
    await tocar('Sair');

    conferirBotoes();
  });
});
