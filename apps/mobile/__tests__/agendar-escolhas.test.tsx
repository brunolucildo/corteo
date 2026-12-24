import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import {
  abrirFluxo,
  ANA,
  ateProfissional,
  CORTE,
  marcar,
  pagina,
  profissional,
  rotasDoFluxo,
  servico,
} from './agenda-falsa';
import { abrirApp, entrar, guardado, json, semRede, simularApi, tocar } from './apoio';

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

const marcado = (papel: 'checkbox' | 'radio', nome: RegExp) =>
  screen.getByRole(papel, { name: nome, checked: true });

describe('serviços e profissional', () => {
  it('sem serviço marcado não avança', async () => {
    simularApi(rotasDoFluxo());
    await abrirFluxo();
    await tocar('Continuar');

    expect(screen.getByText('Escolha pelo menos um serviço.')).toBeTruthy();
    expect(screen.queryByText('Escolha o profissional')).toBeNull();
  });

  it('com dois serviços, só quem faz os dois, mais "qualquer"', async () => {
    simularApi(rotasDoFluxo());
    await ateProfissional([/Corte/, /Barba/]);

    expect(await screen.findByRole('radio', { name: 'Ana Fictícia' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Qualquer profissional' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Bia Fictícia' })).toBeNull();
  });

  it('sem profissional escolhido não avança', async () => {
    simularApi(rotasDoFluxo());
    await ateProfissional();
    await screen.findByRole('radio', { name: 'Ana Fictícia' });
    await tocar('Continuar');

    expect(screen.getByText('Escolha o profissional.')).toBeTruthy();
  });

  it('ninguém faz tudo: explica e não oferece "qualquer"', async () => {
    simularApi(rotasDoFluxo({ 'GET /v1/profissionais': pagina([]) }));
    await ateProfissional();

    expect(await screen.findByText(/Nenhum profissional faz todos os serviços/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Qualquer profissional' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
  });

  it('sem serviços na barbearia: estado vazio', async () => {
    simularApi(rotasDoFluxo({ 'GET /v1/servicos': pagina([]) }));
    await abrirApp();
    await entrar();
    await tocar('Agendar horário');

    expect(await screen.findByText(/ainda não tem serviços/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
  });

  it('falha ao carregar permite tentar de novo', async () => {
    let vezes = 0;
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': (c) => (vezes++ === 0 ? semRede(c) : pagina([ANA])(c)),
      }),
    );
    await ateProfissional();
    // O cliente repete o `GET` uma vez antes de desistir.
    await screen.findByRole('radio', { name: 'Ana Fictícia' });
  });

  it('mais de 20 serviços não são marcados', async () => {
    const muitos = Array.from({ length: 21 }, (_, i) => servico(`s-${i}`, `Serviço ${i + 1}`));
    simularApi(rotasDoFluxo({ 'GET /v1/servicos': pagina(muitos) }));
    await abrirApp();
    await entrar();
    await tocar('Agendar horário');
    for (let i = 1; i <= 21; i++) await marcar('checkbox', new RegExp(`^Serviço ${i},`));

    expect(screen.getByText('Escolha no máximo 20 serviços.')).toBeTruthy();
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(20);
  });

  it('busca todas as páginas do catálogo', async () => {
    const chamadas = simularApi(
      rotasDoFluxo({
        'GET /v1/servicos': ({ consulta }) => {
          const n = Number(consulta['pagina'] ?? 1);
          const itens = n === 1 ? [CORTE] : [servico('s-2', 'Sobrancelha')];
          return json({ itens, pagina: n, tamanho: 100, total: 2 });
        },
      }),
    );
    await abrirFluxo();

    expect(await screen.findByRole('checkbox', { name: /Sobrancelha/ })).toBeTruthy();
    const paginas = chamadas.filter((c) => c.consulta['tamanho'] === '100');
    expect(paginas.map((c) => c.consulta['pagina'])).toEqual(['1', '2']);
  });

  it('voltar mantém as escolhas, e o serviço que o profissional não faz o desmarca', async () => {
    simularApi(
      rotasDoFluxo({
        'GET /v1/profissionais': pagina([ANA, profissional('p-bia', 'Bia Fictícia', [CORTE])]),
      }),
    );
    await ateProfissional();
    await marcar('radio', 'Bia Fictícia');
    await tocar('Voltar');
    expect(marcado('checkbox', /Corte/)).toBeTruthy();
    await tocar('Continuar');
    expect(marcado('radio', /Bia/)).toBeTruthy();

    await tocar('Voltar');
    await marcar('checkbox', /Barba/);
    await tocar('Continuar');

    await screen.findByRole('radio', { name: 'Ana Fictícia' });
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });
});
