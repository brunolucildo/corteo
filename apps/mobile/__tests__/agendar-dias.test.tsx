import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import { ateHorario, consultas, horarios, HOJE, marcar, rotasDoFluxo } from './agenda-falsa';
import { guardado, json, simularApi, tocar } from './apoio';

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

const dias = () =>
  screen
    .getAllByRole('radio', { name: /de janeiro$/ })
    .map((r) => r.props.accessibilityLabel as string);

describe('dia e horário', () => {
  it('oferece exatamente 8 dias, a partir do hoje da barbearia', async () => {
    simularApi(rotasDoFluxo());
    await ateHorario();
    await screen.findByRole('radio', { name: '10:00' });

    expect(dias()).toEqual([
      'terça, 5 de janeiro',
      'quarta, 6 de janeiro',
      'quinta, 7 de janeiro',
      'sexta, 8 de janeiro',
      'sábado, 9 de janeiro',
      'domingo, 10 de janeiro',
      'segunda, 11 de janeiro',
      'terça, 12 de janeiro',
    ]);
    expect(screen.getByRole('radio', { name: 'terça, 5 de janeiro', checked: true })).toBeTruthy();
  });

  it('mostra a hora da barbearia como veio, com o aparelho em outro fuso', async () => {
    const anterior = process.env['TZ'];
    process.env['TZ'] = 'Asia/Tokyo';
    try {
      simularApi(rotasDoFluxo());
      await ateHorario();

      expect(await screen.findByRole('radio', { name: '10:00' })).toBeTruthy();
      expect(screen.getByText('Horários da barbearia (America/Sao_Paulo)')).toBeTruthy();
      expect(dias()[0]).toBe('terça, 5 de janeiro');
    } finally {
      process.env['TZ'] = anterior;
    }
  });

  it('escolher outro dia consulta esse dia e limpa o horário', async () => {
    const chamadas = simularApi(rotasDoFluxo());
    await ateHorario();
    await marcar('radio', '10:00');

    await marcar('radio', 'quinta, 7 de janeiro');
    await screen.findByRole('radio', { name: '10:00' });

    expect(consultas(chamadas).at(-1)?.consulta['data']).toBe('2027-01-07');
    await tocar('Continuar');
    expect(screen.getByText('Escolha o horário.')).toBeTruthy();
  });

  it('dia sem horários sugere o próximo que a API indicou', async () => {
    simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': (c) =>
          (c.consulta['data'] ?? HOJE) === HOJE
            ? horarios([], '2027-01-08')(c)
            : horarios(['09:00'])(c),
      }),
    );
    await ateHorario();

    expect(await screen.findByText('Sem horários livres em terça, 5 de janeiro.')).toBeTruthy();
    await tocar('Ir para sexta, 8 de janeiro');

    expect(await screen.findByRole('radio', { name: '09:00' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'sexta, 8 de janeiro', checked: true })).toBeTruthy();
  });

  it('dia sem horários e sem sugestão', async () => {
    simularApi(rotasDoFluxo({ 'GET /v1/agendamentos/horarios-disponiveis': horarios([], null) }));
    await ateHorario();

    expect(await screen.findByText(/Sem horários livres/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Ir para/ })).toBeNull();
  });

  it('dia que venceu (virada do dia) recomeça do hoje da API', async () => {
    let virou = false;
    const chamadas = simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': (c) => {
          if (virou && c.consulta['data'] === '2027-01-07') {
            return json({ erros: [{ campo: 'data', mensagem: 'x' }] }, 422);
          }
          return horarios()(c);
        },
      }),
    );
    await ateHorario();
    await screen.findByRole('radio', { name: '10:00' });
    virou = true;

    await marcar('radio', 'quinta, 7 de janeiro');
    await screen.findByRole('radio', { name: '10:00' });

    expect(consultas(chamadas).at(-1)?.consulta['data']).toBeUndefined();
    expect(screen.getByRole('radio', { name: 'terça, 5 de janeiro', checked: true })).toBeTruthy();
  });

  it('profissional desativado na consulta mostra a mensagem própria', async () => {
    simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': () =>
          json({ erros: [{ campo: 'profissionalId', mensagem: 'TEXTO DA API' }] }, 422),
      }),
    );
    await ateHorario();

    expect(await screen.findByText(/Esse profissional não está mais disponível/)).toBeTruthy();
    expect(screen.queryByText('TEXTO DA API')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
  });
});
