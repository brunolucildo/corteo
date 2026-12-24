import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import {
  abrirFluxo,
  agendado,
  ateResumo,
  consultas,
  envios,
  inicioDe,
  HOJE,
  rotasDoFluxo,
} from './agenda-falsa';
import { abrirApp, AURORA, entrar, guardado, json, simularApi, tocar, vinculos } from './apoio';

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('agendar pelo caminho mais curto', () => {
  it('um serviço, qualquer profissional, horário de hoje: mostra quem a API atribuiu', async () => {
    const chamadas = simularApi(rotasDoFluxo());
    await ateResumo();
    await tocar('Confirmar agendamento');

    expect(await screen.findByText('Agendamento registrado')).toBeTruthy();
    expect(screen.getByText('Agendado')).toBeTruthy();
    expect(screen.getByText('Bia Fictícia')).toBeTruthy();
    expect(screen.getByText('10:00 (America/Sao_Paulo)')).toBeTruthy();
    expect(screen.getByText('terça, 5 de janeiro')).toBeTruthy();

    const [envio] = envios(chamadas);
    expect(envios(chamadas)).toHaveLength(1);
    expect(envio?.barbearia).toBe('b-1');
    expect(envio?.chave).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
    // Sem `clienteId`: o cadastro vem da conta.
    expect(JSON.parse(envio!.corpo)).toEqual({
      profissionalId: 'qualquer',
      servicoIds: ['s-corte'],
      inicio: inicioDe(HOJE, '10:00').inicio,
    });
    // A primeira consulta não supõe o dia: o hoje é o da barbearia.
    expect(consultas(chamadas)[0]?.consulta).toEqual({
      servicoIds: 's-corte',
      profissionalId: 'qualquer',
    });
  });

  it('depois do sucesso os passos somem e "Voltar ao início" volta ao início', async () => {
    simularApi(rotasDoFluxo());
    await ateResumo();
    await tocar('Confirmar agendamento');
    await screen.findByText('Agendamento registrado');

    expect(screen.queryByRole('button', { name: 'Confirmar agendamento' })).toBeNull();
    await tocar('Voltar ao início');

    expect(await screen.findByRole('button', { name: 'Agendar horário' })).toBeTruthy();
  });

  it('mostra o horário do servidor quando a repetição o devolve mudado', async () => {
    simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': agendado({ inicio: inicioDe('2027-01-06', '14:30').inicio }),
      }),
    );
    await ateResumo();
    await tocar('Confirmar agendamento');

    expect(await screen.findByText('14:30 (America/Sao_Paulo)')).toBeTruthy();
    expect(screen.getByText('quarta, 6 de janeiro')).toBeTruthy();
  });

  it('cadastro desativado: mensagem própria, sem o texto da API', async () => {
    simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': () =>
          json({ erros: [{ campo: 'clienteId', mensagem: 'TEXTO DA API' }] }, 422),
      }),
    );
    await ateResumo();
    await tocar('Confirmar agendamento');

    expect(
      await screen.findByText(/cadastro de cliente nesta barbearia está desativado/),
    ).toBeTruthy();
    expect(screen.queryByText('TEXTO DA API')).toBeNull();
    expect(screen.queryByText('Agendamento registrado')).toBeNull();
  });

  it('403 ao confirmar volta ao início e avisa', async () => {
    let vezes = 0;
    simularApi(
      rotasDoFluxo({
        'GET /v1/vinculos': () => json({ itens: vezes++ === 0 ? [AURORA] : [] }),
        'POST /v1/agendamentos': () => json({}, 403),
      }),
    );
    await ateResumo();
    await tocar('Confirmar agendamento');

    expect(await screen.findByText('Seu acesso a essa barbearia mudou.')).toBeTruthy();
    expect(screen.getByText('Informe o código da sua barbearia')).toBeTruthy();
  });

  it.each(['barbeiro', 'administrador'])('%s não tem o botão de agendar', async (papel) => {
    simularApi({ 'GET /v1/vinculos': vinculos({ ...AURORA, papel }) });
    await abrirApp();
    await entrar();
    await screen.findByText('Barbearia Aurora');

    expect(screen.queryByRole('button', { name: 'Agendar horário' })).toBeNull();
  });

  it('o cliente tem o botão e chega à lista de serviços por categoria', async () => {
    simularApi(rotasDoFluxo());
    await abrirFluxo();

    expect(screen.getByRole('header', { name: 'Cabelo' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Barba' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Corte, R$ 45,00 · 30 min' })).toBeTruthy();
  });
});
