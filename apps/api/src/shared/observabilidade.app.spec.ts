import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module.js';
import { SondaBanco } from '../infrastructure/sonda-banco.js';
import { configurarApp } from './configurar-app.js';

// Valores FICTÍCIOS usados apenas como sentinelas.
const SENTINELAS = [
  'sentinela.fake@exemplo.invalid',
  '+55 11 90000-0000',
  '000.000.000-00',
  'SenhaFicticia#999',
  'tokenficticio-abc123xyz',
];

describe('erros e logs (R6)', () => {
  let app: INestApplication;
  const saida: string[] = [];

  beforeAll(async () => {
    // Segredo FICTÍCIO: o limite de tentativas chaveia por HMAC antes de tocar o banco indisponível.
    process.env['LIMITE_SEGREDO'] = 'limite-segredo-ficticio-de-teste-com-mais-de-32-bytes';
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterEach(() => {
    saida.length = 0;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    delete process.env['LIMITE_SEGREDO'];
    await app.close();
  });

  function capturarLog(): void {
    vi.spyOn(process.stdout, 'write').mockImplementation(((trecho: string | Uint8Array) => {
      saida.push(String(trecho));
      return true;
    }) as typeof process.stdout.write);
  }

  it('rota inexistente devolve problem+json sem query no instance', async () => {
    const r = await request(app.getHttpServer()).get('/v1/nao-existe?email=x');

    expect(r.status).toBe(404);
    expect(r.headers['content-type']).toContain('application/problem+json');
    const corpo = JSON.parse(r.text) as Record<string, unknown>;
    expect(corpo).toMatchObject({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      instance: '/v1/nao-existe',
    });
    expect(typeof corpo['detail']).toBe('string');
    expect(corpo['correlationId']).toBe(r.headers['x-correlation-id']);
    expect(r.text).not.toContain('email=x');
  });

  it('aceita id de correlação válido e o devolve', async () => {
    const id = 'req-12345678';
    const r = await request(app.getHttpServer()).get('/v1/saude').set('X-Correlation-Id', id);
    expect(r.headers['x-correlation-id']).toBe(id);
  });

  it('substitui id de correlação inválido por UUID', async () => {
    const r = await request(app.getHttpServer()).get('/v1/saude').set('X-Correlation-Id', 'x y;<>');
    expect(r.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('loga método, caminho, status, duração e correlationId, sem dados pessoais', async () => {
    capturarLog();
    const [email, telefone, cpf, senha, token] = SENTINELAS as [
      string,
      string,
      string,
      string,
      string,
    ];

    const r = await request(app.getHttpServer())
      .post(`/v1/nao-existe?email=${encodeURIComponent(email)}&cpf=${cpf}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', `sessao=${token}`)
      .send({ email, telefone, cpf, senha, token });
    const log = saida.join('');
    vi.restoreAllMocks();

    expect(r.status).toBe(404);
    for (const sentinela of SENTINELAS) {
      expect(log).not.toContain(sentinela);
      expect(log).not.toContain(encodeURIComponent(sentinela));
      expect(r.text).not.toContain(sentinela);
    }
    const linhas = log
      .split('\n')
      .filter((l) => l.trim() !== '')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    const registro = linhas.find((l) => l['mensagem'] === 'requisicao');
    expect(registro).toMatchObject({
      nivel: 'info',
      metodo: 'POST',
      caminho: '/v1/nao-existe',
      status: 404,
      correlationId: r.headers['x-correlation-id'],
    });
    expect(typeof registro?.['duracaoMs']).toBe('number');
  });

  it('JSON malformado com senha sentinela: 400 neutro, sem eco na resposta nem no log (R10)', async () => {
    capturarLog();
    const [email, , , senha] = SENTINELAS as [string, string, string, string];

    const r = await request(app.getHttpServer())
      .post('/v1/autenticacao/cadastro')
      .set('Content-Type', 'application/json')
      .send(`{"email":"${email}","senha":"${senha}",`);
    const log = saida.join('');
    vi.restoreAllMocks();

    expect(r.status).toBe(400);
    expect(JSON.parse(r.text)).toMatchObject({ detail: 'Corpo da requisição inválido.' });
    for (const sentinela of [email, senha]) {
      expect(r.text).not.toContain(sentinela);
      expect(log).not.toContain(sentinela);
    }
  });

  it('cadastro válido com o banco indisponível: 503 neutro, sem e-mail nem senha no log (R10)', async () => {
    capturarLog();
    const [email, , , senha] = SENTINELAS as [string, string, string, string];

    const r = await request(app.getHttpServer()).post('/v1/autenticacao/cadastro').send({
      nome: 'Pessoa Ficticia',
      email,
      senha,
      termosVersao: '2026-12-22-provisorio',
      privacidadeVersao: '2026-12-22-provisorio',
    });
    const log = saida.join('');
    vi.restoreAllMocks();

    expect(r.status).toBe(503);
    expect(r.headers['content-type']).toContain('application/problem+json');
    for (const sentinela of [email, senha]) {
      expect(r.text).not.toContain(sentinela);
      expect(log).not.toContain(sentinela);
    }
  });
});
