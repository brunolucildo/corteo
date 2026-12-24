// Lacunas do fluxo de agendamento: chave de idempotência, sessão, respostas fora de ordem, troca de
// barbearia, acesso por link, paginação e evento ao vivo. Só dados fictícios.
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { router } from 'expo-router';
import { act, screen } from 'expo-router/testing-library';
import {
  agendado,
  ANA,
  BIA,
  consultas,
  envios,
  horarios,
  HOJE,
  marcar,
  rotasDoFluxo,
  ateHorario,
  ateResumo,
  abrirFluxo,
  ateProfissional,
} from './agenda-falsa';
import {
  abrirApp,
  AURORA,
  BRISA,
  entrar,
  fluxoFalso,
  guardado,
  json,
  semRede,
  simularApi,
  tocar,
  vinculos,
} from './apoio';

const CONFIRMAR = 'Confirmar agendamento';
const INCERTO = /Tente novamente: ele não será criado em dobro/;
const SESSAO = 'Sua sessão terminou. Entre novamente.';
const CEDRO = { barbeariaId: 'b-3', barbeariaNome: 'Barbearia Cedro', papel: 'cliente' };
const DOURADA = { barbeariaId: 'b-4', barbeariaNome: 'Barbearia Dourada', papel: 'administrador' };

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('idempotência', () => {
  it('voltar sem mudar nada e confirmar de novo repete a chave da dúvida', async () => {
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
    await tocar('Continuar');
    await screen.findByRole('button', { name: CONFIRMAR });
    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo] = envios(chamadas);
    expect(envios(chamadas)).toHaveLength(2);
    expect(segundo?.chave).toBe(primeiro?.chave);
  });

  it('401 no envio renova a sessão e repete com a mesma chave', async () => {
    let vezes = 0;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => (vezes++ === 0 ? json({}, 401) : agendado()(c)),
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo] = envios(chamadas);
    expect(envios(chamadas)).toHaveLength(2);
    expect(segundo?.chave).toBe(primeiro?.chave);
    expect(chamadas.some((c) => c.caminho === '/v1/autenticacao/renovar')).toBe(true);
  });

  it('401 e renovação recusada: volta ao login com aviso e não repete o envio', async () => {
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': () => json({}, 401),
        '/v1/autenticacao/renovar': () => json({}, 401),
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);

    expect(await screen.findByText(SESSAO)).toBeTruthy();
    expect(envios(chamadas)).toHaveLength(1);
    expect(guardado.size).toBe(0);
  });

  it('depois de 409, a nova tentativa com outro horário usa outra chave', async () => {
    let vezes = 0;
    const chamadas = simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': (c) => (vezes++ === 0 ? json({}, 409) : agendado()(c)),
      }),
    );
    await ateResumo();
    await tocar(CONFIRMAR);
    await screen.findByText('Esse horário acabou de ser ocupado.');
    await screen.findByRole('radio', { name: '10:00' });

    await marcar('radio', '10:15');
    await tocar('Continuar');
    await tocar(CONFIRMAR);

    await screen.findByText('Agendamento registrado');
    const [primeiro, segundo] = envios(chamadas);
    expect(envios(chamadas)).toHaveLength(2);
    expect(segundo?.chave).not.toBe(primeiro?.chave);
  });
});

describe('respostas fora de ordem e escolhas', () => {
  it('resposta de um dia anterior, que chega depois, não substitui o dia escolhido', async () => {
    let liberar: () => void = () => undefined;
    const espera = new Promise<void>((resolver) => (liberar = resolver));
    simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': async (c) => {
          const data = c.consulta['data'];
          if (data === '2027-01-06') {
            await espera;
            return horarios(['09:00'])(c);
          }
          return horarios(data === '2027-01-07' ? ['11:00'] : ['10:00'])(c);
        },
      }),
    );
    await ateHorario();
    await screen.findByRole('radio', { name: '10:00' });

    await marcar('radio', 'quarta, 6 de janeiro');
    await marcar('radio', 'quinta, 7 de janeiro');
    await screen.findByRole('radio', { name: '11:00' });
    await act(async () => liberar());

    expect(screen.queryByRole('radio', { name: '09:00' })).toBeNull();
    expect(screen.getByRole('radio', { name: '11:00' })).toBeTruthy();
  });

  it('mudar a lista de serviços limpa o horário já escolhido', async () => {
    simularApi(rotasDoFluxo());
    await abrirFluxo();
    await marcar('checkbox', /Corte/);
    await tocar('Continuar');
    await marcar('radio', 'Qualquer profissional');
    await tocar('Continuar');
    await marcar('radio', '10:00');

    await tocar('Voltar');
    await tocar('Voltar');
    await marcar('checkbox', /Barba/);
    await tocar('Continuar');
    await tocar('Continuar');

    expect(await screen.findByRole('radio', { name: '10:00' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: '10:00', checked: true })).toBeNull();
  });

  it('a lista de profissionais busca todas as páginas', async () => {
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': (c) => {
          const pagina = c.consulta['pagina'] ?? '1';
          return json(
            pagina === '1'
              ? { itens: [ANA], pagina: 1, tamanho: 1, total: 2 }
              : { itens: [BIA], pagina: 2, tamanho: 1, total: 2 },
          );
        },
      }),
    );
    await ateProfissional();

    expect(await screen.findByRole('radio', { name: 'Ana Fictícia' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Bia Fictícia' })).toBeTruthy();
  });
});

describe('sessão e papéis', () => {
  it('sessão perdida ao consultar horários leva ao login com aviso', async () => {
    simularApi(
      rotasDoFluxo({
        'GET /v1/agendamentos/horarios-disponiveis': () => json({}, 401),
        '/v1/autenticacao/renovar': () => json({}, 401),
      }),
    );
    await ateHorario();

    expect(await screen.findByText(SESSAO)).toBeTruthy();
    expect(guardado.size).toBe(0);
  });

  it('trocar de barbearia não leva as escolhas para a outra', async () => {
    const chamadas = simularApi(rotasDoFluxo({ 'GET /v1/vinculos': vinculos(AURORA, CEDRO) }));
    await abrirApp();
    await entrar();
    await tocar('Escolher Barbearia Aurora');
    await tocar('Agendar horário');
    await marcar('checkbox', /Corte/);

    // Sair do fluxo pelo gesto de voltar (o do aparelho), não por um atalho.
    await act(async () => router.back());
    await tocar('Trocar de barbearia');
    await tocar('Escolher Barbearia Cedro');
    await tocar('Agendar horário');

    await screen.findByRole('checkbox', { name: /Corte/ });
    expect(screen.getByRole('checkbox', { name: /Corte/, checked: false })).toBeTruthy();
    const servicos = chamadas.filter((c) => c.caminho === '/v1/servicos');
    expect(servicos.at(-1)?.barbearia).toBe('b-3');
  });

  it.each([
    ['barbeiro', BRISA, 'Seu papel: Barbeiro'],
    ['administrador', DOURADA, 'Seu papel: Administrador'],
  ])('%s que abre o fluxo por link cai no início', async (_papel, vinculo, rotulo) => {
    simularApi({ 'GET /v1/vinculos': vinculos(vinculo) });
    await abrirApp();
    await entrar();
    await screen.findByText(rotulo);

    await act(async () => router.navigate('/agendar'));

    expect(await screen.findByText(rotulo)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Agendar horário' })).toBeNull();
  });
});

describe('evento ao vivo', () => {
  it('com "qualquer profissional", evento de qualquer profissional reconsulta a lista', async () => {
    const fluxo = fluxoFalso();
    const chamadas = simularApi(rotasDoFluxo({ '/v1/eventos': fluxo.rota }));
    await ateHorario();
    await screen.findByRole('radio', { name: '10:00' });
    const daTela = fluxo.conexoes.at(-1)!;
    await act(async () => daTela.enviar('conexao.aberta'));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    const antes = consultas(chamadas).length;

    await act(async () =>
      daTela.enviar('disponibilidade.alterada', {
        profissionalId: 'p-bia',
        dataInicio: HOJE,
        dataFim: HOJE,
      }),
    );
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });

    expect(consultas(chamadas).length - antes).toBe(1);
  });
});
