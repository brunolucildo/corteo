import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { agendado, ateResumo, consultas, envios, marcar, rotasDoFluxo } from './agenda-falsa';
import { guardado, json, semRede, simularApi, tocar } from './apoio';
import { gerarChave } from '../src/agendamento/chave';

const CONFIRMAR = 'Confirmar agendamento';
const INCERTO = /Tente novamente: ele não será criado em dobro/;
const ANTERIOR = /O envio anterior não teve resposta/;

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('conflito, repetição e rede', () => {
  it('409 volta aos horários, reconsulta e mantém as escolhas', async () => {
    const chamadas = simularApi(rotasDoFluxo({ 'POST /v1/agendamentos': () => json({}, 409) }));
    await ateResumo();
    const antes = consultas(chamadas).length;
    await tocar(CONFIRMAR);

    expect(await screen.findByText('Esse horário acabou de ser ocupado.')).toBeTruthy();
    await screen.findByRole('radio', { name: '10:00' });
    expect(consultas(chamadas).length).toBeGreaterThan(antes);
    expect(screen.queryByRole('button', { name: CONFIRMAR })).toBeNull();
    await tocar('Voltar');
    expect(
      screen.getByRole('radio', { name: 'Qualquer profissional', checked: true }),
    ).toBeTruthy();
  });

  it.each([
    ['inicio', /Esse horário não está mais disponível/, 'Escolha o dia e o horário'],
    ['servicoIds', /Um dos serviços escolhidos não está mais disponível/, 'Escolha os serviços'],
    ['profissionalId', /Esse profissional não está mais disponível/, 'Escolha o profissional'],
  ])('422 em %s volta ao passo que resolve', async (campo, mensagem, titulo) => {
    simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': () => json({ erros: [{ campo, mensagem: 'x' }] }, 422),
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.getByRole('header', { name: titulo })).toBeTruthy();
  });

  it('422 sem campo conhecido fica no resumo com mensagem genérica', async () => {
    simularApi(rotasDoFluxo({ 'POST /v1/agendamentos': () => json({ detail: 'TEXTO' }, 422) }));
    await ateResumo();
    await tocar(CONFIRMAR);

    expect(await screen.findByText('Confira os dados informados.')).toBeTruthy();
    expect(screen.queryByText('TEXTO')).toBeNull();
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['sem rede', () => Promise.reject(new TypeError('sem rede'))],
    ['503', () => json({}, 503)],
  ])('%s: avisa a dúvida e repetir usa a mesma chave', async (_nome, falha) => {
    let vezes = 0;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => (vezes++ === 0 ? falha() : agendado()(c)),
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);
    expect(await screen.findByText(INCERTO)).toBeTruthy();

    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo] = envios(chamadas);
    expect(envios(chamadas)).toHaveLength(2);
    expect(segundo?.chave).toBe(primeiro?.chave);
    expect(segundo?.corpo).toBe(primeiro?.corpo);
  });

  it('mudar a escolha depois da dúvida avisa e gera outra chave', async () => {
    let vezes = 0;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => (vezes++ === 0 ? semRede(c) : agendado()(c)),
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);
    await screen.findByText(INCERTO);

    await tocar('Voltar');
    expect(await screen.findByText(ANTERIOR)).toBeTruthy();
    await marcar('radio', '10:15');
    await tocar('Continuar');
    expect(await screen.findByText(ANTERIOR)).toBeTruthy();
    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo] = envios(chamadas);
    expect(segundo?.chave).not.toBe(primeiro?.chave);
  });

  it('dois toques geram um só envio e o botão fica bloqueado', async () => {
    let liberar: () => void = () => undefined;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': async (c) => {
          await new Promise<void>((resolver) => (liberar = resolver));
          return agendado()(c);
        },
      }),
    );
    await ateResumo();
    const botao = screen.getByRole('button', { name: CONFIRMAR });

    await act(async () => {
      fireEvent.press(botao);
      fireEvent.press(botao);
    });
    expect(
      screen.getByRole('button', { name: CONFIRMAR, disabled: true, busy: true }),
    ).toBeTruthy();
    await act(async () => liberar());

    await screen.findByText('Agendamento registrado');
    expect(envios(chamadas)).toHaveLength(1);
  });

  it('a chave é única e no formato da API', () => {
    const chaves = new Set(Array.from({ length: 500 }, gerarChave));

    expect(chaves.size).toBe(500);
    for (const chave of chaves) expect(chave).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });
});
