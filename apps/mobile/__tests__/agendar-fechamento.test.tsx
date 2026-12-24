import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import { inspect } from 'node:util';
import { StyleSheet } from 'react-native';
import { ateResumo, marcar, rotasDoFluxo } from './agenda-falsa';
import {
  abrirApp,
  EMAIL,
  entrar,
  guardado,
  json,
  preencher,
  semRede,
  SENHA,
  simularApi,
  tocar,
} from './apoio';

// Dados FICTÍCIOS. Rótulos e alvo de toque em cada passo, e nada sensível no log.

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

function conferirControles(campos: string[] = []) {
  const controles = [
    ...screen.queryAllByRole('button'),
    ...screen.queryAllByRole('checkbox'),
    ...screen.queryAllByRole('radio'),
    ...campos.map((rotulo) => screen.getByLabelText(rotulo)),
  ];
  expect(controles.length).toBeGreaterThan(0);
  for (const controle of controles) {
    expect(controle.props.accessibilityLabel).toBeTruthy();
    const estilo = StyleSheet.flatten(controle.props.style) as { minHeight?: number };
    expect(estilo.minHeight).toBeGreaterThanOrEqual(48);
  }
}

describe('acessibilidade do agendamento', () => {
  it('cada passo tem controles rotulados, com alvo de 48 e estado de seleção', async () => {
    simularApi(rotasDoFluxo());
    await abrirApp();
    await entrar();
    await tocar('Agendar horário');
    await screen.findByRole('checkbox', { name: /Corte/ });
    conferirControles();
    await marcar('checkbox', /Corte/);
    expect(screen.getByRole('checkbox', { name: /Corte/, checked: true })).toBeTruthy();
    await tocar('Continuar');
    await screen.findByRole('radio', { name: 'Ana Fictícia' });
    conferirControles();
    await marcar('radio', 'Qualquer profissional');
    await tocar('Continuar');
    await marcar('radio', '10:00');
    expect(screen.getByRole('radio', { name: '10:00', checked: true })).toBeTruthy();
    conferirControles();
    await tocar('Continuar');
    await screen.findByRole('button', { name: 'Confirmar agendamento' });
    conferirControles(['Observações (opcional)']);
    await tocar('Confirmar agendamento');
    await screen.findByText('Agendamento registrado');
    conferirControles();
  });
});

describe('log do agendamento', () => {
  it('sucesso, recusa e falha de rede não escrevem observações, nomes nem token', async () => {
    const escritas: unknown[] = [];
    for (const nivel of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
      jest.spyOn(console, nivel).mockImplementation((...args: unknown[]) => {
        escritas.push(...args);
      });
    }
    let vezes = 0;
    simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => {
          vezes += 1;
          if (vezes === 1) return semRede(c);
          return json({ erros: [{ campo: 'clienteId', mensagem: 'x' }] }, 422);
        },
      }),
    );
    await ateResumo();
    await preencher('Observações (opcional)', 'SENTINELA-OBSERVACAO');
    await tocar('Confirmar agendamento');
    await screen.findByText(/não será criado em dobro/);
    await tocar('Confirmar agendamento');
    await screen.findByText(/está desativado/);

    const texto = escritas.map((e) => inspect(e, { depth: null })).join('\n');
    for (const sensivel of [
      'SENTINELA-OBSERVACAO',
      'Ana Fictícia',
      'Pessoa Ficticia',
      EMAIL,
      SENHA,
      'acesso-',
      'refresh-',
    ]) {
      expect(texto).not.toContain(sensivel);
    }
  });
});
