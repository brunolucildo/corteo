import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import { agendado, ateProfissional, envios, marcar, rotasDoFluxo } from './agenda-falsa';
import { guardado, preencher, simularApi, tocar } from './apoio';

const OBSERVACOES = 'Observações (opcional)';

beforeEach(() => {
  guardado.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

async function resumoComDoisServicos() {
  await ateProfissional([/Corte/, /Barba/]);
  await marcar('radio', 'Ana Fictícia');
  await tocar('Continuar');
  await marcar('radio', '10:15');
  await tocar('Continuar');
  await screen.findByRole('button', { name: 'Confirmar agendamento' });
}

describe('resumo e observações', () => {
  it('soma duração (sem o tempo adicional) e preço', async () => {
    simularApi(rotasDoFluxo());
    await resumoComDoisServicos();

    expect(screen.getByText('Ana Fictícia')).toBeTruthy();
    expect(screen.getByText('terça, 5 de janeiro')).toBeTruthy();
    expect(screen.getByText('10:15 (America/Sao_Paulo)')).toBeTruthy();
    expect(screen.getByText('50 min')).toBeTruthy();
    expect(screen.getByText('R$ 75,50')).toBeTruthy();
    expect(screen.getByText('0/300 · Não informe dados de saúde.')).toBeTruthy();
  });

  it('o sucesso usa o preço da resposta, que pode ter mudado', async () => {
    simularApi(
      rotasDoFluxo({
        'POST /v1/agendamentos': agendado({
          itens: [
            {
              servicoId: 's-corte',
              nome: 'Corte',
              precoCentavos: 9900,
              duracaoMinutos: 45,
              tempoAdicionalMinutos: 0,
            },
          ],
        }),
      }),
    );
    await resumoComDoisServicos();
    await tocar('Confirmar agendamento');

    await screen.findByText('Agendamento registrado');
    expect(screen.getByText('R$ 99,00')).toBeTruthy();
    expect(screen.getByText('45 min')).toBeTruthy();
  });

  it('aceita 300 caracteres contando como a API (emoji vale um)', async () => {
    const chamadas = simularApi(rotasDoFluxo());
    await resumoComDoisServicos();
    const texto = `${'a'.repeat(299)}💈`;
    await preencher(OBSERVACOES, `  ${texto}  `);
    expect(screen.getByText(/^300\/300/)).toBeTruthy();

    await tocar('Confirmar agendamento');

    await screen.findByText('Agendamento registrado');
    expect(JSON.parse(envios(chamadas)[0]!.corpo).observacoes).toBe(texto);
  });

  it('recusa 301 com mensagem e não envia', async () => {
    const chamadas = simularApi(rotasDoFluxo());
    await resumoComDoisServicos();
    await preencher(OBSERVACOES, `${'a'.repeat(300)}💈`);
    await tocar('Confirmar agendamento');

    expect(screen.getByText(/passam de 300 caracteres/)).toBeTruthy();
    expect(envios(chamadas)).toHaveLength(0);
  });

  it('voltar e avançar mantém as observações', async () => {
    simularApi(rotasDoFluxo());
    await resumoComDoisServicos();
    await preencher(OBSERVACOES, 'Texto fictício');
    await tocar('Voltar');
    await screen.findByRole('radio', { name: '10:15', checked: true });
    await tocar('Continuar');

    expect((await screen.findByLabelText(OBSERVACOES)).props.value).toBe('Texto fictício');
  });
});
