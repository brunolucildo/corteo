import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen } from 'expo-router/testing-library';
import { AppState, type AppStateStatus } from 'react-native';
import { abrirApp, entrar, fluxoFalso, guardado, json, simularApi } from './apoio';

const CONECTANDO = 'Conectando…';
const INDISPONIVEL = 'Atualização ao vivo indisponível';

let mudarEstado: (estado: AppStateStatus) => void = () => undefined;

beforeEach(() => {
  guardado.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_tipo, ouvinte) => {
    mudarEstado = ouvinte as typeof mudarEstado;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

async function noInicio() {
  await abrirApp();
  await entrar();
  expect(await screen.findByText('Barbearia Aurora')).toBeTruthy();
}

describe('indicador de atualização ao vivo', () => {
  it('conecta com o token e a barbearia, e some quando está ao vivo', async () => {
    const fluxo = fluxoFalso();
    const chamadas = simularApi({ '/v1/eventos': fluxo.rota });
    await noInicio();

    expect(await screen.findByText(CONECTANDO)).toBeTruthy();
    expect(chamadas.find((c) => c.caminho === '/v1/eventos')?.barbearia).toBe('b-1');
    await act(async () => fluxo.conexoes[0]!.enviar('conexao.aberta'));

    expect(screen.queryByText(CONECTANDO)).toBeNull();
    expect(screen.queryByText(INDISPONIVEL)).toBeNull();
  });

  it('avisa que ficou indisponível quando o fluxo cai, sem atrapalhar a tela', async () => {
    const fluxo = fluxoFalso();
    simularApi({ '/v1/eventos': fluxo.rota });
    await noInicio();
    await act(async () => fluxo.conexoes[0]!.enviar('conexao.aberta'));

    await act(async () => fluxo.conexoes[0]!.encerrar());

    expect(await screen.findByText(INDISPONIVEL)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar de barbearia' })).toBeTruthy();
  });

  it('sem permissão, fica indisponível', async () => {
    simularApi({ '/v1/eventos': () => json({}, 403) });
    await noInicio();

    expect(await screen.findByText(INDISPONIVEL)).toBeTruthy();
  });

  it('fecha em segundo plano e reabre ao voltar', async () => {
    const fluxo = fluxoFalso();
    simularApi({ '/v1/eventos': fluxo.rota });
    await noInicio();
    await act(async () => fluxo.conexoes[0]!.enviar('conexao.aberta'));

    await act(async () => mudarEstado('background'));
    expect(fluxo.conexoes[0]!.fechada).toBe(true);
    expect(fluxo.conexoes).toHaveLength(1);

    await act(async () => mudarEstado('active'));
    expect(fluxo.conexoes).toHaveLength(2);
    expect(screen.getByText(CONECTANDO)).toBeTruthy();
  });
});
