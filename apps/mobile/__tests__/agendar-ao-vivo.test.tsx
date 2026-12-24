import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen } from 'expo-router/testing-library';
import { ateHorario, consultas, horarios, marcar, rotasDoFluxo } from './agenda-falsa';
import { fluxoFalso, guardado, semRede, simularApi, tocar } from './apoio';

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

/** Passa da espera curta que junta os eventos. */
const esperar = () =>
  act(async () => {
    // `renderRouter` usa relógio falso.
    await jest.advanceTimersByTimeAsync(500);
  });

/** O fluxo de cada conexão fica na mão do teste; a última é a da tela de horários. */
async function nosHorarios(horas: () => string[] = () => ['10:00', '10:15']) {
  const fluxo = fluxoFalso();
  const chamadas = simularApi(
    rotasDoFluxo({
      '/v1/eventos': fluxo.rota,
      'GET /v1/agendamentos/horarios-disponiveis': (c) => horarios(horas())(c),
    }),
  );
  await ateHorario('Ana Fictícia');
  await screen.findByRole('radio', { name: '10:00' });
  const daTela = fluxo.conexoes.at(-1)!;
  await act(async () => daTela.enviar('conexao.aberta'));
  await esperar();
  return { fluxo, chamadas, daTela };
}

const mudou = (extra: object) => ({
  profissionalId: 'p-ana',
  dataInicio: '2027-01-05',
  dataFim: '2027-01-05',
  ...extra,
});

describe('horários ao vivo', () => {
  it('o início fecha a conexão quando perde o foco', async () => {
    const { fluxo } = await nosHorarios();

    expect(fluxo.conexoes[0]!.fechada).toBe(true);
    expect(fluxo.conexoes.filter((c) => !c.fechada)).toHaveLength(1);
  });

  it.each([
    ['da data e do profissional', mudou({}), 1],
    ['de período sem datas', mudou({ dataInicio: null, dataFim: null }), 1],
    ['de outra data', mudou({ dataInicio: '2027-01-09', dataFim: '2027-01-09' }), 0],
    ['de outro profissional', mudou({ profissionalId: 'p-bia' }), 0],
  ])('evento %s: %i reconsulta(s)', async (_nome, evento, esperado) => {
    const { chamadas, daTela } = await nosHorarios();
    const antes = consultas(chamadas).length;

    await act(async () => daTela.enviar('disponibilidade.alterada', evento));
    await esperar();

    expect(consultas(chamadas).length - antes).toBe(esperado);
  });

  it('o horário escolhido some da lista: limpa a escolha e avisa', async () => {
    let horas = ['10:00', '10:15'];
    const { daTela } = await nosHorarios(() => horas);
    await marcar('radio', '10:00');
    horas = ['10:15'];

    await act(async () => daTela.enviar('disponibilidade.alterada', mudou({})));
    await esperar();

    expect(screen.queryByRole('radio', { name: '10:00' })).toBeNull();
    expect(screen.getByText('O horário que você escolheu não está mais livre.')).toBeTruthy();
    await tocar('Continuar');
    expect(screen.getByText('Escolha o horário.')).toBeTruthy();
  });

  it('a reabertura da conexão reconsulta', async () => {
    const { chamadas, daTela } = await nosHorarios();
    const antes = consultas(chamadas).length;

    await act(async () => daTela.enviar('conexao.aberta'));
    await esperar();

    expect(consultas(chamadas).length).toBe(antes + 1);
  });

  it('falha na reconsulta mantém a lista, avisa e permite atualizar', async () => {
    const fluxo = fluxoFalso();
    let fora = false;
    simularApi(
      rotasDoFluxo({
        '/v1/eventos': fluxo.rota,
        'GET /v1/agendamentos/horarios-disponiveis': (c) => (fora ? semRede(c) : horarios()(c)),
      }),
    );
    await ateHorario();
    await screen.findByRole('radio', { name: '10:00' });
    fora = true;

    await act(async () => fluxo.conexoes.at(-1)!.enviar('conexao.aberta'));
    await esperar();

    expect(screen.getByText('A lista pode estar desatualizada.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '10:00' })).toBeTruthy();
    fora = false;
    await tocar('Atualizar');
    await screen.findByRole('radio', { name: '10:00' });
    expect(screen.queryByText('A lista pode estar desatualizada.')).toBeNull();
  });
});
