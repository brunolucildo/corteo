import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import { inspect } from 'node:util';
import {
  abrirApp,
  AURORA,
  BRISA,
  EMAIL,
  entrar,
  guardado,
  json,
  preencher,
  SENHA,
  semRede,
  simularApi,
  tocar,
  vinculos,
} from './apoio';

type Elemento = ReturnType<typeof screen.getByRole>;

/** Todo controle visível tem rótulo e área tocável de pelo menos 48 (cobre os 44 pt do iOS). */
function conferirControles(campos: string[] = []) {
  const controles: Elemento[] = [
    ...screen.queryAllByRole('button'),
    ...screen.queryAllByRole('checkbox'),
    ...campos.map((rotulo) => screen.getByLabelText(rotulo)),
  ];
  expect(controles.length).toBeGreaterThan(0);
  for (const controle of controles) {
    expect(controle.props.accessibilityLabel).toBeTruthy();
    const estilo = StyleSheet.flatten(controle.props.style) as { minHeight?: number };
    expect(estilo.minHeight).toBeGreaterThanOrEqual(48);
  }
}

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('acessibilidade', () => {
  it('login, cadastro e termos', async () => {
    simularApi({ '/v1/saude': semRede });
    await abrirApp();
    await screen.findByText('Sem conexão com o servidor.');
    conferirControles(['E-mail', 'Senha']);

    await tocar('Criar conta');
    await screen.findByLabelText('Nome');
    conferirControles(['Nome', 'E-mail', 'Senha']);

    await tocar('Ler os termos de uso');
    await screen.findByRole('button', { name: 'Voltar' });
    conferirControles();
  });

  it('código, início, escolha e nova barbearia', async () => {
    let consultas = 0;
    simularApi({
      'GET /v1/vinculos': () => json({ itens: consultas++ === 0 ? [] : [AURORA, BRISA] }),
      'POST /v1/vinculos': () => json(AURORA, 201),
    });
    await abrirApp();
    await entrar();
    await screen.findByLabelText('Código da barbearia');
    conferirControles(['Código da barbearia']);

    await preencher('Código da barbearia', 'AURORA12');
    await tocar('Entrar na barbearia');
    await screen.findByText('Barbearia Aurora');
    conferirControles();

    await tocar('Trocar de barbearia');
    await screen.findByRole('button', { name: 'Entrar em outra barbearia' });
    conferirControles();

    await tocar('Entrar em outra barbearia');
    await screen.findByLabelText('Código da barbearia');
    conferirControles(['Código da barbearia']);
  });
});

describe('log', () => {
  it('o fluxo completo não escreve e-mail, nome, senha, código nem token', async () => {
    const escritas: unknown[] = [];
    for (const nivel of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
      jest.spyOn(console, nivel).mockImplementation((...args: unknown[]) => {
        escritas.push(...args);
      });
    }
    simularApi({ 'GET /v1/vinculos': vinculos(), 'POST /v1/vinculos': () => json(AURORA, 201) });
    await abrirApp();
    await tocar('Criar conta');
    await preencher('Nome', 'Pessoa Ficticia');
    await preencher('E-mail', EMAIL);
    await preencher('Senha', SENHA);
    for (const caixa of screen.getAllByRole('checkbox')) await fireEvent.press(caixa);
    await tocar('Criar conta');
    await preencher('Código da barbearia', 'AURORA12');
    await tocar('Entrar na barbearia');
    await screen.findByText('Barbearia Aurora');
    await tocar('Sair');
    await screen.findByRole('button', { name: 'Entrar' });
    // Erro de login e falha de rede também não são registrados.
    simularApi({ '/v1/autenticacao/entrar': semRede });
    await entrar();
    await screen.findByText(/Não foi possível falar com o servidor/);

    const texto = escritas.map((e) => inspect(e, { depth: null })).join('\n');
    for (const sensivel of [EMAIL, 'Pessoa Ficticia', SENHA, 'AURORA12', 'acesso-', 'refresh-']) {
      expect(texto).not.toContain(sensivel);
    }
  });
});
