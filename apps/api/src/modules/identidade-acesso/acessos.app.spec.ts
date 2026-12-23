import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LimiteMemoria } from '../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioSessaoMemoria,
} from '../../../test/repositorios-memoria.js';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { LimiteRequisicoes } from '../../shared/limite-requisicoes.js';
import { Relogio } from '../../shared/relogio.js';
import type { Papel } from '../../shared/autenticacao/papel.js';
import { HashSenha } from './application/portas.js';
import { VERSOES_ATUAIS } from './domain/consentimento.js';
import { RepositorioConta, RepositorioSessao, RepositorioVinculo } from './domain/repositorios.js';
import { HashSenhaArgon2 } from './infrastructure/hash-senha-argon2.js';

const ORIGEM = 'http://127.0.0.1:3200';
const ORIGEM_ESTRANHA = 'http://site-estranho.invalid';
const CSRF = { Origin: ORIGEM, 'X-Corteo-Requisicao': 'web' };
// Dados FICTÍCIOS.
const SENHA = 'SenhaSentinela#4242';
const EMAIL = 'acessos.ficticio@exemplo.invalid';
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const OUTRA_BARBEARIA = '22222222-2222-4222-8222-222222222222';

/** Vínculos controlados pelo teste; o resto do caminho (guarda, executor de leitura) é o real. */
class RepositorioVinculoFixo extends RepositorioVinculo {
  readonly vinculos = new Map<string, { id: string; papel: Papel }>();
  readonly barbeariasListadas: string[] = [];

  buscarAtivo(
    contaId: string,
    barbeariaId: string,
  ): Promise<{ id: string; papel: Papel } | undefined> {
    return Promise.resolve(this.vinculos.get(`${contaId}|${barbeariaId}`));
  }

  listarDaBarbearia(barbeariaId: string): Promise<{ itens: never[]; total: number }> {
    this.barbeariasListadas.push(barbeariaId);
    return Promise.resolve({ itens: [], total: 0 });
  }
}

describe('GET /v1/acessos (app, sem Docker)', () => {
  let app: INestApplication;
  let contas: RepositorioContaMemoria;
  let vinculos: RepositorioVinculoFixo;
  const relogio = new RelogioFixo();
  const ambienteAnterior = { ...process.env };
  let acesso: string;
  let contaId: string;

  beforeAll(async () => {
    process.env['JWT_SEGREDO'] = 'segredo-jwt-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['WEB_ORIGEM'] = ORIGEM;
    contas = new RepositorioContaMemoria();
    vinculos = new RepositorioVinculoFixo();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(RepositorioConta)
      .useValue(contas)
      .overrideProvider(RepositorioSessao)
      .useValue(new RepositorioSessaoMemoria())
      .overrideProvider(RepositorioVinculo)
      .useValue(vinculos)
      .overrideProvider(Relogio)
      .useValue(relogio)
      .overrideProvider(LimiteRequisicoes)
      .useValue(new LimiteMemoria())
      .overrideProvider(HashSenha)
      .useValue(new HashSenhaArgon2({ memoriaKiB: 64, iteracoes: 1, paralelismo: 1 }))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();

    // Conta e sessão reais (cadastro e login pelos casos de uso de produção).
    const cadastro = await request(app.getHttpServer()).post('/v1/autenticacao/cadastro').send({
      nome: 'Pessoa Ficticia',
      email: EMAIL,
      senha: SENHA,
      termosVersao: VERSOES_ATUAIS.termos,
      privacidadeVersao: VERSOES_ATUAIS.privacidade,
    });
    expect(cadastro.status).toBe(201);
    contaId = (cadastro.body as { id: string }).id;
    const login = await request(app.getHttpServer())
      .post('/v1/autenticacao/entrar')
      .set(CSRF)
      .send({ email: EMAIL, senha: SENHA });
    expect(login.status).toBe(200);
    acesso = (login.body as { tokenAcesso: string }).tokenAcesso;
  });

  beforeEach(() => {
    vinculos.vinculos.clear();
    vinculos.barbeariasListadas.length = 0;
  });

  afterAll(async () => {
    await app?.close();
    for (const chave of ['JWT_SEGREDO', 'WEB_ORIGEM']) {
      const antes = ambienteAnterior[chave];
      if (antes === undefined) delete process.env[chave];
      else process.env[chave] = antes;
    }
  });

  const http = () => request(app.getHttpServer());
  const comToken = (cabecalhos: Record<string, string> = {}) => ({
    Authorization: `Bearer ${acesso}`,
    ...cabecalhos,
  });

  it('sem token é 401, antes de qualquer verificação de barbearia', async () => {
    const r = await http().get('/v1/acessos').set({ 'X-Barbearia': BARBEARIA });

    expect(r.status).toBe(401);
    expect(vinculos.barbeariasListadas).toEqual([]);
  });

  it.each([
    ['sem o cabeçalho', undefined],
    ['vazio', ''],
    ['que não é UUID', 'nao-e-um-uuid'],
    ['com dois valores', `${BARBEARIA}, ${OUTRA_BARBEARIA}`],
  ])('cabeçalho X-Barbearia %s é 400 problem+json, sem consultar vínculo', async (_nome, valor) => {
    vinculos.vinculos.set(`${contaId}|${BARBEARIA}`, { id: 'v-1', papel: 'administrador' });
    const cabecalhos: Record<string, string> = valor === undefined ? {} : { 'X-Barbearia': valor };

    const r = await http().get('/v1/acessos').set(comToken(cabecalhos));

    expect(r.status).toBe(400);
    expect(r.headers['content-type']).toContain('application/problem+json');
    expect(r.text).not.toContain(acesso);
    expect(vinculos.barbeariasListadas).toEqual([]);
  });

  it('UUID sem vínculo ativo (ou barbearia inativa, que vira o mesmo caso) é 403', async () => {
    const r = await http()
      .get('/v1/acessos')
      .set(comToken({ 'X-Barbearia': BARBEARIA }));

    expect(r.status).toBe(403);
    expect(r.headers['content-type']).toContain('application/problem+json');
    expect(vinculos.barbeariasListadas).toEqual([]);
  });

  it.each(['cliente', 'barbeiro'] as const)(
    'vínculo de %s nesta barbearia é 403 e não lista os acessos',
    async (papel) => {
      vinculos.vinculos.set(`${contaId}|${BARBEARIA}`, { id: 'v-2', papel });

      const r = await http()
        .get('/v1/acessos')
        .set(comToken({ 'X-Barbearia': BARBEARIA }));

      expect(r.status).toBe(403);
      expect(vinculos.barbeariasListadas).toEqual([]);
    },
  );

  it('administrador da barbearia recebe 200 sem cache e a listagem usa a barbearia do vínculo', async () => {
    vinculos.vinculos.set(`${contaId}|${BARBEARIA}`, { id: 'v-3', papel: 'administrador' });

    const r = await http()
      .get('/v1/acessos')
      .set(comToken({ 'X-Barbearia': BARBEARIA }));

    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toEqual({ itens: [], pagina: 1, tamanho: 20, total: 0 });
    expect(vinculos.barbeariasListadas).toEqual([BARBEARIA]);
  });

  it('administrador de outra barbearia não lê esta (403, sem listar)', async () => {
    vinculos.vinculos.set(`${contaId}|${BARBEARIA}`, { id: 'v-4', papel: 'administrador' });

    const r = await http()
      .get('/v1/acessos')
      .set(comToken({ 'X-Barbearia': OUTRA_BARBEARIA }));

    expect(r.status).toBe(403);
    expect(vinculos.barbeariasListadas).toEqual([]);
  });

  it('paginação inválida é 400 (antes de listar)', async () => {
    vinculos.vinculos.set(`${contaId}|${BARBEARIA}`, { id: 'v-5', papel: 'administrador' });

    const r = await http()
      .get('/v1/acessos?pagina=0')
      .set(comToken({ 'X-Barbearia': BARBEARIA }));

    expect(r.status).toBe(400);
    expect(vinculos.barbeariasListadas).toEqual([]);
  });

  describe('CORS com X-Barbearia e PATCH', () => {
    it('preflight da origem da web permite PATCH e o cabeçalho X-Barbearia', async () => {
      const r = await http().options('/v1/acessos/00000000-0000-4000-8000-000000000000').set({
        Origin: ORIGEM,
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'authorization,content-type,x-barbearia',
      });

      expect(r.headers['access-control-allow-origin']).toBe(ORIGEM);
      expect(r.headers['access-control-allow-credentials']).toBe('true');
      expect(r.headers['access-control-allow-methods']).toContain('PATCH');
      expect(r.headers['access-control-allow-headers']?.toLowerCase()).toContain('x-barbearia');
      expect(r.headers['access-control-allow-headers']?.toLowerCase()).toContain('authorization');
    });

    it('preflight de outra origem não recebe nenhum cabeçalho CORS', async () => {
      const r = await http().options('/v1/acessos').set({
        Origin: ORIGEM_ESTRANHA,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'x-barbearia',
      });

      expect(r.headers['access-control-allow-origin']).toBeUndefined();
      expect(r.headers['access-control-allow-methods']).toBeUndefined();
    });
  });
});
