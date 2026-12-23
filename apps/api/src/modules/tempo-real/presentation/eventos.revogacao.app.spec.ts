import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { abrirFluxo, escutar, type FluxoAberto } from '../../../../test/fluxo-sse.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { AppModule } from '../../../app.module.js';
import { SondaBanco } from '../../../infrastructure/sonda-banco.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../../shared/autenticacao/index.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import { BancoIndisponivelError } from '../../../shared/executor-transacional.js';
import { Relogio } from '../../../shared/relogio.js';
import { AcessoTempoReal } from '../application/acesso.js';
import { ConexoesTempoReal, PERIODO_DO_PULSO_MS } from '../application/conexoes.js';

// Revogação e expiração do fluxo SSE com a API inteira, sem Docker: o relógio é fixo, o temporizador é
// chamado por `pulsar()` e a revalidação é um dublê que pode simular banco fora. Dados FICTÍCIOS.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'token-ficticio-revogacao';
const INTERVALO_DO_BATIMENTO_MS = 25_000;

describe('GET /v1/eventos: revogação e expiração (app, sem Docker)', () => {
  let app: INestApplication;
  let base: string;
  let relogio: RelogioFixo;
  let conexoes: ConexoesTempoReal;
  let expiraEm: Date;
  let revalidacao: 'ok' | 'banco_fora' | 'sessao_encerrada';
  const abertos: FluxoAberto[] = [];

  beforeAll(async () => {
    relogio = new RelogioFixo(new Date('2027-01-05T12:00:00.000Z'));
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Relogio)
      .useValue(relogio)
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({
        verificar: async (token: string) =>
          token === TOKEN ? { contaId: 'conta-ficticia', sessaoId: 's', expiraEm } : undefined,
      })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async (_conta: string, barbeariaId: string) => ({
          vinculoId: 'v',
          barbeariaId,
          papel: 'administrador',
        }),
      })
      .overrideProvider(AcessoTempoReal)
      .useValue({
        ler: async () => ({ fuso: 'America/Sao_Paulo' }),
        revalidar: async () => {
          if (revalidacao === 'banco_fora') throw new BancoIndisponivelError();
          if (revalidacao === 'sessao_encerrada') return 'sessao_expirada' as const;
          return undefined;
        },
      })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    base = await escutar(app);
    conexoes = app.get(ConexoesTempoReal);
  });

  afterAll(async () => {
    for (const fluxo of abertos) fluxo.fechar();
    if (app) await app.close();
  });

  async function abrir(): Promise<FluxoAberto> {
    const fluxo = await abrirFluxo(base, {
      Authorization: `Bearer ${TOKEN}`,
      'X-Barbearia': BARBEARIA,
    });
    abertos.push(fluxo);
    await fluxo.ate(1);
    return fluxo;
  }

  async function motivoDoFim(fluxo: FluxoAberto): Promise<unknown> {
    await fluxo.fim;
    const ultimo = fluxo.eventos.at(-1);
    expect(ultimo?.tipo).toBe('conexao.encerrada');
    return ultimo?.['motivo'];
  }

  it('banco fora na revalidação encerra a conexão com "servidor" (falha fechada)', async () => {
    expiraEm = new Date(relogio.agora().getTime() + 15 * 60_000);
    revalidacao = 'banco_fora';
    const fluxo = await abrir();

    relogio.avancarMs(INTERVALO_DO_BATIMENTO_MS);
    await conexoes.pulsar();

    expect(await motivoDoFim(fluxo)).toBe('servidor');
    expect(conexoes.total).toBe(0);
  });

  it('sessão encerrada na revalidação, sem banco fora, encerra com "sessao_expirada"', async () => {
    expiraEm = new Date(relogio.agora().getTime() + 15 * 60_000);
    revalidacao = 'sessao_encerrada';
    const fluxo = await abrir();

    relogio.avancarMs(INTERVALO_DO_BATIMENTO_MS);
    await conexoes.pulsar();

    expect(await motivoDoFim(fluxo)).toBe('sessao_expirada');
  });

  it('o token vence no relógio: encerra antes da próxima revalidação, sem consultar o banco', async () => {
    revalidacao = 'banco_fora';
    expiraEm = new Date(relogio.agora().getTime() + PERIODO_DO_PULSO_MS);
    const fluxo = await abrir();

    // Passa o prazo, mas ainda não chega a hora do batimento: o temporizador de 5 s encerra.
    relogio.avancarMs(PERIODO_DO_PULSO_MS);
    await conexoes.pulsar();

    expect(await motivoDoFim(fluxo)).toBe('sessao_expirada');
    expect(fluxo.eventos.map((e) => e.tipo)).toEqual(['conexao.aberta', 'conexao.encerrada']);
  });

  it('o batimento sai só no intervalo certo; a conexão segue aberta e sem evento novo', async () => {
    revalidacao = 'ok';
    expiraEm = new Date(relogio.agora().getTime() + 15 * 60_000);
    const fluxo = await abrir();

    relogio.avancarMs(INTERVALO_DO_BATIMENTO_MS - PERIODO_DO_PULSO_MS);
    await conexoes.pulsar();
    expect(fluxo.texto()).not.toContain(': batimento');

    relogio.avancarMs(PERIODO_DO_PULSO_MS);
    await conexoes.pulsar();
    // O comentário chega pela leitura do fluxo, em outro ciclo: espera, sem prazo fixo.
    await vi.waitFor(() => expect(fluxo.texto()).toContain(': batimento'));
    expect(fluxo.eventos.map((e) => e.tipo)).toEqual(['conexao.aberta']);
    fluxo.fechar();
  });
});
