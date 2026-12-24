// Correções da revisão do fluxo de agendamento: chaves por conteúdo, trava de envio, avisos,
// virada do dia, respostas atrasadas e acessibilidade. Só dados fictícios.
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen } from 'expo-router/testing-library';
import {
  abrirFluxo,
  agendado,
  ANA,
  ateHorario,
  ateProfissional,
  ateResumo,
  BARBA,
  BIA,
  consultas,
  envios,
  horarios,
  marcar,
  pagina,
  profissional,
  rotasDoFluxo,
} from './agenda-falsa';
import { fluxoFalso, guardado, json, semRede, simularApi, tocar, type Rota } from './apoio';

const CONFIRMAR = 'Confirmar agendamento';
const INCERTO = /Tente novamente: ele não será criado em dobro/;
const OCUPADO = 'Esse horário acabou de ser ocupado.';
const DESATIVADO = /Seu cadastro de cliente nesta barbearia está desativado/;

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

/** Segura a resposta até `liberar()`. */
function adiada(rota: Rota) {
  let liberar: () => void = () => undefined;
  const espera = new Promise<void>((resolver) => (liberar = resolver));
  return {
    rota: (async (c) => {
      await espera;
      return rota(c);
    }) as Rota,
    liberar: () => act(async () => liberar()),
  };
}

const passarTempo = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(500);
  });

describe('chave de idempotência por conteúdo', () => {
  it('A sem resposta, B recusado: voltar ao A repete a chave do A', async () => {
    let vezes = 0;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => {
          vezes += 1;
          if (vezes === 1) return semRede(c);
          return vezes === 2 ? json({}, 409) : agendado()(c);
        },
      }),
    );
    await ateResumo('10:00');
    await tocar(CONFIRMAR);
    await screen.findByText(INCERTO);

    await tocar('Voltar');
    await marcar('radio', '10:15');
    await tocar('Continuar');
    await tocar(CONFIRMAR);
    await screen.findByText(OCUPADO);

    await marcar('radio', '10:00');
    await tocar('Continuar');
    expect(await screen.findByText(INCERTO)).toBeTruthy();
    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo, terceiro] = envios(chamadas);
    expect(segundo?.chave).not.toBe(primeiro?.chave);
    expect(terceiro?.chave).toBe(primeiro?.chave);
  });

  it('a ordem em que os serviços foram marcados não muda a chave', async () => {
    let vezes = 0;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => (vezes++ === 0 ? semRede(c) : agendado()(c)),
      }),
    );
    await ateProfissional([/Corte/, /Barba/]);
    await marcar('radio', 'Ana Fictícia');
    await tocar('Continuar');
    await marcar('radio', '10:00');
    await tocar('Continuar');
    await tocar(CONFIRMAR);
    await screen.findByText(INCERTO);

    await tocar('Voltar');
    await tocar('Voltar');
    await tocar('Voltar');
    await marcar('checkbox', /Corte/);
    await marcar('checkbox', /Corte/);
    await tocar('Continuar');
    await tocar('Continuar');
    await marcar('radio', '10:00');
    await tocar('Continuar');
    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo] = envios(chamadas);
    expect(segundo?.corpo).not.toBe(primeiro?.corpo);
    expect(segundo?.chave).toBe(primeiro?.chave);
  });
});

describe('envio no ar e tela desmontada', () => {
  it('voltar durante o envio não permite um segundo POST', async () => {
    const envio = adiada(agendado());
    const chamadas = simularApi(rotasDoFluxo({ 'POST /v1/agendamentos': envio.rota }));
    await ateResumo();
    await tocar(CONFIRMAR);

    await tocar('Voltar');
    await tocar('Continuar');
    const botao = await screen.findByRole('button', { name: CONFIRMAR, busy: true });
    await tocar(botao.props['accessibilityLabel'] as string);
    expect(envios(chamadas)).toHaveLength(1);

    await envio.liberar();
    expect(await screen.findByText('Agendamento registrado')).toBeTruthy();
  });

  it('o horário do próprio envio no ar não é dado como perdido', async () => {
    const envio = adiada(agendado());
    let enviado = false;
    simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': (c) =>
          horarios(enviado ? ['10:15'] : ['10:00', '10:15'])(c),
        'POST /v1/agendamentos': (c) => {
          enviado = true;
          return envio.rota(c);
        },
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);
    await tocar('Voltar');
    await screen.findByRole('radio', { name: '10:15' });
    await act(async () => undefined);
    expect(screen.queryByText(/não está mais livre/)).toBeNull();
    await tocar('Continuar');
    expect(await screen.findByRole('button', { name: CONFIRMAR, busy: true })).toBeTruthy();

    await tocar('Voltar');
    await envio.liberar();
    expect(await screen.findByText('Agendamento registrado')).toBeTruthy();
  });

  it.each<[string, Rota, string | RegExp]>([
    ['409', () => json({}, 409), OCUPADO],
    [
      'recusa que fica no resumo',
      () => json({ erros: [{ campo: 'clienteId', mensagem: 'x' }] }, 422),
      DESATIVADO,
    ],
  ])('%s com o resumo já fechado vira aviso no passo atual', async (_nome, rota, mensagem) => {
    const envio = adiada(rota);
    simularApi(rotasDoFluxo({ 'POST /v1/agendamentos': envio.rota }));
    await ateResumo();
    await tocar(CONFIRMAR);
    await tocar('Voltar');

    await envio.liberar();

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Escolha o dia e o horário' })).toBeTruthy();
  });

  it.each<[string, Rota, string | RegExp]>([
    ['409 (resumo sem horário)', () => json({}, 409), OCUPADO],
    [
      'recusa que fica no resumo',
      () => json({ erros: [{ campo: 'clienteId', mensagem: 'x' }] }, 422),
      DESATIVADO,
    ],
  ])('%s com o resumo reaberto mostra o aviso nele', async (_nome, rota, mensagem) => {
    const envio = adiada(rota);
    simularApi(rotasDoFluxo({ 'POST /v1/agendamentos': envio.rota }));
    await ateResumo();
    await tocar(CONFIRMAR);
    await tocar('Voltar');
    await tocar('Continuar');

    await envio.liberar();

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Confira o agendamento' })).toBeTruthy();
  });
});

describe('avisos, virada do dia e respostas atrasadas', () => {
  it('o aviso do 422 continua quando o profissional sai da lista', async () => {
    let saiu = false;
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': (c) => pagina(saiu ? [ANA] : [ANA, BIA])(c),
        'POST /v1/agendamentos': () => {
          saiu = true;
          return json({ erros: [{ campo: 'profissionalId', mensagem: 'x' }] }, 422);
        },
      }),
    );
    await ateHorario('Bia Fictícia');
    await marcar('radio', '10:00');
    await tocar('Continuar');
    await tocar(CONFIRMAR);

    await screen.findByRole('header', { name: 'Escolha o profissional' });
    await act(async () => undefined);
    expect(screen.queryByRole('radio', { name: 'Bia Fictícia' })).toBeNull();
    expect(screen.getByText(/Esse profissional não está mais disponível/)).toBeTruthy();
  });

  it('depois da virada do dia, a janela começa no novo hoje', async () => {
    let hojeDaApi = '2027-01-05';
    simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': (c) =>
          horarios()({ ...c, consulta: { data: c.consulta['data'] ?? hojeDaApi } }),
      }),
    );
    await ateHorario();
    await screen.findByRole('radio', { name: 'terça, 5 de janeiro' });

    hojeDaApi = '2027-01-06';
    await tocar('Voltar');
    await tocar('Continuar');

    expect(
      await screen.findByRole('radio', { name: 'quarta, 6 de janeiro', checked: true }),
    ).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'terça, 5 de janeiro' })).toBeNull();
  });

  it('consulta que chega depois de sair do passo não muda a escolha', async () => {
    const fluxo = fluxoFalso();
    let segurar = false;
    const atrasada = adiada(horarios(['11:00']));
    const chamadas = simularApi(
      rotasDoFluxo({
        '/v1/eventos': fluxo.rota,
        'GET /v1/agendamentos/horarios-disponiveis': (c) =>
          segurar ? atrasada.rota(c) : horarios()(c),
      }),
    );
    await ateHorario();
    await marcar('radio', '10:00');
    await passarTempo();
    const antes = consultas(chamadas).length;
    segurar = true;
    await act(async () => fluxo.conexoes.at(-1)!.enviar('conexao.aberta'));
    await passarTempo();
    expect(consultas(chamadas).length).toBeGreaterThan(antes);

    await tocar('Continuar');
    await atrasada.liberar();

    expect(screen.getByRole('button', { name: CONFIRMAR })).toBeTruthy();
  });

  it('lista que chega depois de sair do passo não muda a escolha', async () => {
    let segurar = false;
    const atrasada = adiada(pagina([ANA]));
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': (c) => (segurar ? atrasada.rota(c) : pagina([ANA, BIA])(c)),
      }),
    );
    await ateHorario('Bia Fictícia');
    segurar = true;
    await tocar('Voltar');
    await tocar('Continuar');

    await atrasada.liberar();
    await marcar('radio', '10:00');
    await tocar('Continuar');

    expect(await screen.findByRole('button', { name: CONFIRMAR })).toBeTruthy();
    expect(screen.getByText('Bia Fictícia')).toBeTruthy();
  });
});

describe('escolhas e listas', () => {
  it('profissional que deixa de executar um serviço deixa de estar escolhido', async () => {
    let mudou = false;
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': (c) =>
          pagina([ANA, mudou ? profissional('p-bia', 'Bia Fictícia', [BARBA]) : BIA])(c),
      }),
    );
    await ateHorario('Bia Fictícia');
    mudou = true;
    await tocar('Voltar');
    await screen.findByRole('radio', { name: 'Ana Fictícia' });
    await act(async () => undefined);
    await tocar('Continuar');

    expect(await screen.findByText('Escolha o profissional.')).toBeTruthy();
  });

  it('recusa da reconsulta de horários não mantém a lista antiga', async () => {
    const fluxo = fluxoFalso();
    let recusar = false;
    simularApi(
      rotasDoFluxo({
        '/v1/eventos': fluxo.rota,
        'GET /v1/agendamentos/horarios-disponiveis': (c) =>
          recusar ? json({ erros: [{ campo: 'servicoIds', mensagem: 'x' }] }, 422) : horarios()(c),
      }),
    );
    await ateHorario();
    await screen.findByRole('radio', { name: '10:00' });
    recusar = true;
    await act(async () => fluxo.conexoes.at(-1)!.enviar('conexao.aberta'));
    await passarTempo();

    expect(await screen.findByText(/Um dos serviços escolhidos/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: '10:00' })).toBeNull();
  });

  it('recusa da recarga de profissionais não mantém a lista antiga', async () => {
    let recusar = false;
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': (c) => (recusar ? json({}, 404) : pagina([ANA, BIA])(c)),
      }),
    );
    await ateHorario();
    recusar = true;
    await tocar('Voltar');

    expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Ana Fictícia' })).toBeNull();
  });
});

describe('apresentação', () => {
  it('os grupos de opção única têm nome', async () => {
    simularApi(rotasDoFluxo());
    await ateProfissional();
    await screen.findByRole('radio', { name: 'Ana Fictícia' });
    expect(screen.getByLabelText('Profissional')).toBeTruthy();

    await marcar('radio', 'Qualquer profissional');
    await tocar('Continuar');
    await screen.findByRole('radio', { name: '10:00' });
    expect(screen.getByLabelText('Dia')).toBeTruthy();
    expect(screen.getByLabelText('Horário')).toBeTruthy();
  });

  it('o recado some quando a pessoa escolhe', async () => {
    simularApi(rotasDoFluxo());
    await ateProfissional();
    await screen.findByRole('radio', { name: 'Ana Fictícia' });
    await tocar('Continuar');
    await screen.findByText('Escolha o profissional.');
    await marcar('radio', 'Qualquer profissional');
    expect(screen.queryByText('Escolha o profissional.')).toBeNull();

    await tocar('Continuar');
    await screen.findByRole('radio', { name: '10:00' });
    await tocar('Continuar');
    await screen.findByText('Escolha o horário.');
    await marcar('radio', '10:00');
    expect(screen.queryByText('Escolha o horário.')).toBeNull();
  });

  it('o texto da opção encolhe para quebrar linha', async () => {
    simularApi(rotasDoFluxo());
    await abrirFluxo();

    let no = screen.getByText('Corte').parent;
    while (no && typeof no.type !== 'string') no = no.parent;
    // Sem o CSS compilado no Jest, confere a classe.
    expect(String(no?.props['className']).split(' ')).toContain('shrink');
  });
});
