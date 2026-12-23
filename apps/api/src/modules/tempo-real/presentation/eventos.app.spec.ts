import 'reflect-metadata';
import { get, type IncomingMessage } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { abrirFluxo, escutar } from '../../../../test/fluxo-sse.js';
import { AppModule } from '../../../app.module.js';
import { SondaBanco } from '../../../infrastructure/sonda-banco.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../../shared/autenticacao/index.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import { BancoIndisponivelError } from '../../../shared/executor-transacional.js';
import { AcessoTempoReal } from '../application/acesso.js';
import { ConexoesTempoReal } from '../application/conexoes.js';

// HTTP real sem Docker: guardas, cabeçalhos do fluxo e log. Dados FICTÍCIOS. O filtro, a revogação e o
// desligamento com PostgreSQL real estão em `eventos.integration.spec.ts`.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const OUTRA = '22222222-2222-4222-8222-222222222222';
const SEM_BANCO = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'token-ficticio-nao-logar';

describe('GET /v1/eventos (app, sem Docker)', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({
        verificar: async (token: string) =>
          token === TOKEN
            ? { contaId: 'conta-ficticia', sessaoId: 's', expiraEm: new Date('2999-01-01') }
            : undefined,
      })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async (_conta: string, barbeariaId: string) =>
          barbeariaId === OUTRA
            ? undefined
            : { vinculoId: 'v', barbeariaId, papel: 'administrador' },
      })
      .overrideProvider(AcessoTempoReal)
      .useValue({
        ler: async (barbeariaId: string) => {
          if (barbeariaId === SEM_BANCO) throw new BancoIndisponivelError();
          return { fuso: 'America/Sao_Paulo' };
        },
        revalidar: async () => undefined,
      })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    base = await escutar(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const cabecalhos = (barbearia?: string, token = TOKEN): Record<string, string> => ({
    Authorization: `Bearer ${token}`,
    ...(barbearia === undefined ? {} : { 'X-Barbearia': barbearia }),
  });

  it.each([
    [401, 'sem token', { 'X-Barbearia': BARBEARIA }],
    [401, 'com token inválido', cabecalhos(BARBEARIA, 'outro')],
    [400, 'sem X-Barbearia', cabecalhos()],
    [403, 'sem vínculo ativo', cabecalhos(OUTRA)],
    [503, 'com o banco fora', cabecalhos(SEM_BANCO)],
  ] as [number, string, Record<string, string>][])(
    'responde %i problem+json %s, antes do fluxo',
    async (status, _caso, enviados) => {
      const resposta = await fetch(`${base}/v1/eventos`, { headers: enviados });

      expect(resposta.status).toBe(status);
      expect(resposta.headers.get('content-type')).toContain('application/problem+json');
      await resposta.body?.cancel();
    },
  );

  it('não aceita o token na URL', async () => {
    const resposta = await fetch(`${base}/v1/eventos?access_token=${TOKEN}`, {
      headers: { 'X-Barbearia': BARBEARIA },
    });

    expect(resposta.status).toBe(401);
    await resposta.body?.cancel();
  });

  it('abre o fluxo com conexao.aberta e registra o fim sem conta, barbearia nem token', async () => {
    const linhas: string[] = [];
    const escrita = vi.spyOn(process.stdout, 'write').mockImplementation((linha) => {
      linhas.push(String(linha));
      return true;
    });
    try {
      const fluxo = await abrirFluxo(base, cabecalhos(BARBEARIA));
      const [aberta] = await fluxo.ate(1);

      expect(fluxo.resposta.status).toBe(200);
      expect(fluxo.resposta.headers.get('content-type')).toBe('text/event-stream');
      expect(fluxo.resposta.headers.get('x-accel-buffering')).toBe('no');
      expect(Object.keys(aberta!).sort()).toEqual(['id', 'instante', 'tipo']);
      expect(aberta!.tipo).toBe('conexao.aberta');

      // O cliente vai embora: a resposta não dispara `finish`.
      fluxo.fechar();
      await vi.waitFor(() => expect(linhas.join('')).toContain('"caminho":"/v1/eventos"'));
      const log = linhas.join('');
      for (const proibido of [TOKEN, 'conta-ficticia', BARBEARIA]) {
        expect(log).not.toContain(proibido);
      }
    } finally {
      escrita.mockRestore();
    }
  });
  it('corta o cliente que não lê, sem guardar eventos sem limite (R10)', async () => {
    const conexoes = app.get(ConexoesTempoReal);
    // `fetch` leria por conta própria: aqui a resposta fica parada, sem consumir o socket.
    const resposta = await new Promise<IncomingMessage>((resolver) => {
      get(`${base}/v1/eventos`, { headers: cabecalhos(BARBEARIA) }, resolver);
    });
    resposta.pause();
    resposta.on('error', () => undefined);
    await vi.waitFor(() => expect(conexoes.total).toBe(1));

    const lote = Array.from({ length: 500 }, () => ({
      destino: { tipo: 'barbearia' as const, barbeariaId: BARBEARIA },
      evento: {
        id: 'x'.repeat(200),
        tipo: 'conexao.aberta' as const,
        instante: '2027-01-05T12:00:00.000Z',
      },
    }));
    // Primeiro enchem os buffers do sistema; depois a fila do servidor passa dos 64 KiB.
    for (let i = 0; i < 400 && conexoes.total > 0; i++) {
      conexoes.publicar(BARBEARIA, () => lote);
      await new Promise((resolver) => setImmediate(resolver));
    }

    await vi.waitFor(() => expect(conexoes.total).toBe(0));
    resposta.destroy();
  }, 30_000);
});
