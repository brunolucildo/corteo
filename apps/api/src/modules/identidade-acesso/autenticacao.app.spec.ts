import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LimiteMemoria } from '../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioSessaoMemoria,
} from '../../../test/repositorios-memoria.js';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { BancoIndisponivelError } from '../../shared/executor-transacional.js';
import { LimiteRequisicoes } from '../../shared/limite-requisicoes.js';
import { Relogio } from '../../shared/relogio.js';
import { HashSenha } from './application/portas.js';
import { VERSOES_ATUAIS } from './domain/consentimento.js';
import { RepositorioConta, RepositorioSessao } from './domain/repositorios.js';
import { HashSenhaArgon2 } from './infrastructure/hash-senha-argon2.js';

const ORIGEM = 'http://127.0.0.1:3200';
const CSRF = { Origin: ORIGEM, 'X-Corteo-Requisicao': 'web' };
// Valores FICTÍCIOS e sentinelas de vazamento.
const SENHA = 'SenhaSentinela#4242';
const EMAIL = 'sentinela.login@exemplo.invalid';

function dadosCadastro(sobrescrever: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    nome: 'Maria Ficticia',
    email: EMAIL,
    senha: SENHA,
    termosVersao: VERSOES_ATUAIS.termos,
    privacidadeVersao: VERSOES_ATUAIS.privacidade,
    ...sobrescrever,
  };
}

function cookieDe(r: request.Response): string {
  const lista = r.headers['set-cookie'] as unknown as string[] | undefined;
  const linha = lista?.find((c) => c.startsWith('corteo_refresh='));
  if (!linha) throw new Error('sem cookie de refresh');
  return linha;
}

function valorDoCookie(linha: string): string {
  return linha.split(';')[0]!.slice('corteo_refresh='.length);
}

describe('autenticação (app, sem Docker)', () => {
  let app: INestApplication;
  let contas: RepositorioContaMemoria;
  let sessoes: RepositorioSessaoMemoria;
  let limite: LimiteMemoria;
  const relogio = new RelogioFixo();
  const saida: string[] = [];
  const ambienteAnterior = { ...process.env };

  beforeAll(async () => {
    process.env['JWT_SEGREDO'] = 'segredo-jwt-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['WEB_ORIGEM'] = ORIGEM;
    contas = new RepositorioContaMemoria();
    sessoes = new RepositorioSessaoMemoria();
    limite = new LimiteMemoria();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(RepositorioConta)
      .useValue(contas)
      .overrideProvider(RepositorioSessao)
      .useValue(sessoes)
      .overrideProvider(Relogio)
      .useValue(relogio)
      .overrideProvider(LimiteRequisicoes)
      .useValue(limite)
      // Custo mínimo só nos testes: a regra (custo real) é coberta em hash-senha-argon2.spec.ts.
      .overrideProvider(HashSenha)
      .useValue(new HashSenhaArgon2({ memoriaKiB: 64, iteracoes: 1, paralelismo: 1 }))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  beforeEach(() => {
    relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
    contas.contas.clear();
    contas.consentimentos.length = 0;
    sessoes.sessoes.clear();
    sessoes.refreshes.clear();
    limite.estados.clear();
  });

  afterEach(() => {
    saida.length = 0;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    for (const chave of ['JWT_SEGREDO', 'WEB_ORIGEM']) {
      const antes = ambienteAnterior[chave];
      if (antes === undefined) delete process.env[chave];
      else process.env[chave] = antes;
    }
  });

  const http = () => request(app.getHttpServer());

  function capturarLog(): void {
    vi.spyOn(process.stdout, 'write').mockImplementation(((trecho: string | Uint8Array) => {
      saida.push(String(trecho));
      return true;
    }) as typeof process.stdout.write);
  }

  async function cadastrar(sobrescrever: Record<string, unknown> = {}): Promise<request.Response> {
    return http().post('/v1/autenticacao/cadastro').send(dadosCadastro(sobrescrever));
  }

  async function logarWeb(email = EMAIL, senha = SENHA): Promise<request.Response> {
    return http().post('/v1/autenticacao/entrar').set(CSRF).send({ email, senha });
  }

  describe('cadastro (R1, R2, R3)', () => {
    it('cria a conta, registra o aceite com data e versão e nunca devolve senha nem hash', async () => {
      const r = await cadastrar();

      expect(r.status).toBe(201);
      expect(r.body).toEqual({ id: expect.any(String), nome: 'Maria Ficticia', email: EMAIL });
      expect(r.text).not.toContain(SENHA);
      expect(r.text).not.toContain('argon2');
      const [conta] = [...contas.contas.values()];
      expect(conta?.senhaHash).toMatch(/^\$argon2id\$/);
      expect(conta?.senhaHash).not.toContain(SENHA);
      expect(contas.consentimentos).toHaveLength(2);
      for (const c of contas.consentimentos) {
        expect(c.versao).toBe(VERSOES_ATUAIS[c.documento]);
        expect(c.aceitoEm).toEqual(relogio.agora());
      }
    });

    it('devolve 400 com erros por campo, todos de uma vez', async () => {
      const r = await cadastrar({ nome: '', email: 'x', senha: 'fraca', termosVersao: undefined });

      expect(r.status).toBe(400);
      expect(r.headers['content-type']).toContain('application/problem+json');
      const campos = (r.body as { erros: Array<{ campo: string }> }).erros.map((e) => e.campo);
      expect(campos.sort()).toEqual(['email', 'nome', 'senha', 'termosVersao']);
      expect(r.text).not.toContain('fraca');
      expect(contas.contas.size).toBe(0);
    });

    it('recusa cadastro sem aceite ou com versão desatualizada', async () => {
      expect((await cadastrar({ privacidadeVersao: undefined })).status).toBe(400);
      const r = await cadastrar({ termosVersao: '1999-antiga' });
      expect(r.status).toBe(400);
      expect(contas.contas.size).toBe(0);
    });

    it('e-mail já cadastrado devolve 409 informando o campo, inclusive com caixa diferente', async () => {
      expect((await cadastrar()).status).toBe(201);
      const r = await cadastrar({ email: EMAIL.toUpperCase() });

      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({
        status: 409,
        detail: 'E-mail já cadastrado.',
        erros: [{ campo: 'email', mensagem: 'E-mail já cadastrado.' }],
      });
      expect(contas.contas.size).toBe(1);
    });

    it('tipos errados no corpo viram erro de campo, não 500', async () => {
      const r = await http()
        .post('/v1/autenticacao/cadastro')
        .send({ nome: 1, email: [], senha: {} });
      expect(r.status).toBe(400);
    });

    it('JSON malformado devolve 400 neutro sem ecoar o trecho (nem a senha)', async () => {
      capturarLog();
      const r = await http()
        .post('/v1/autenticacao/cadastro')
        .set('Content-Type', 'application/json')
        .send(`{"email":"${EMAIL}","senha":"${SENHA}",`);
      const log = saida.join('');
      vi.restoreAllMocks();

      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ detail: 'Corpo da requisição inválido.' });
      for (const sentinela of [SENHA, EMAIL]) {
        expect(r.text).not.toContain(sentinela);
        expect(log).not.toContain(sentinela);
      }
    });
  });

  describe('login (R4, R5)', () => {
    beforeEach(async () => {
      await cadastrar();
    });

    it('modo cookie: refresh só no cookie (HttpOnly, Secure, SameSite=Strict, Path), nunca no corpo', async () => {
      const r = await logarWeb();

      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        tokenAcesso: expect.any(String),
        tipoToken: 'Bearer',
        expiraEm: '2026-12-22T12:15:00.000Z',
        expiraEmSegundos: 900,
      });
      expect(r.headers['cache-control']).toBe('no-store');
      const cookie = cookieDe(r);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).toContain('Path=/v1/autenticacao');
      expect(cookie).not.toMatch(/Domain=/i);
      expect(cookie).toContain('Expires=Thu, 21 Jan 2027 12:00:00 GMT');
      expect(r.text).not.toContain(valorDoCookie(cookie));
      expect(sessoes.sessoes.size).toBe(1);
    });

    it('modo cookie exige Origin da web e cabeçalho próprio (403), sem tocar a senha', async () => {
      const semNada = await http()
        .post('/v1/autenticacao/entrar')
        .send({ email: EMAIL, senha: SENHA });
      const origemErrada = await http()
        .post('/v1/autenticacao/entrar')
        .set({ Origin: 'http://evil.invalid', 'X-Corteo-Requisicao': 'web' })
        .send({ email: EMAIL, senha: SENHA });
      const semCabecalho = await http()
        .post('/v1/autenticacao/entrar')
        .set({ Origin: ORIGEM })
        .send({ email: EMAIL, senha: SENHA });

      for (const r of [semNada, origemErrada, semCabecalho]) {
        expect(r.status).toBe(403);
        expect(r.headers['set-cookie']).toBeUndefined();
      }
      expect(sessoes.sessoes.size).toBe(0);
    });

    it('modo explícito `corpo` devolve o refresh no corpo e nenhum cookie', async () => {
      const r = await http()
        .post('/v1/autenticacao/entrar')
        .send({ email: EMAIL, senha: SENHA, modo: 'corpo' });

      expect(r.status).toBe(200);
      expect(r.body.tokenRenovacao).toHaveLength(43);
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(r.headers['cache-control']).toBe('no-store');
    });

    it('senha errada e e-mail inexistente: mesmo status e mesmo corpo (R5)', async () => {
      const a = await logarWeb(EMAIL, 'Errada#1234');
      const b = await logarWeb('ninguem@exemplo.invalid', 'Errada#1234');
      const c = await logarWeb('isto-nao-e-email', 'Errada#1234');

      for (const r of [a, b, c]) expect(r.status).toBe(401);
      const neutro = (r: request.Response): unknown =>
        Object.fromEntries(
          Object.entries(r.body as Record<string, unknown>).filter(([c]) => c !== 'correlationId'),
        );
      expect(neutro(a)).toEqual(neutro(b));
      expect(neutro(a)).toEqual(neutro(c));
      expect(a.body.detail).toBe('Credenciais inválidas.');
      expect(sessoes.sessoes.size).toBe(0);
    });

    it('campos ausentes no login devolvem 400 por campo', async () => {
      const r = await http().post('/v1/autenticacao/entrar').set(CSRF).send({});
      expect(r.status).toBe(400);
      expect((r.body as { erros: unknown[] }).erros).toHaveLength(2);
    });

    it('banco indisponível no login devolve 503 problem+json neutro', async () => {
      vi.spyOn(contas, 'buscarPorEmail').mockRejectedValue(new BancoIndisponivelError());
      const r = await logarWeb();
      expect(r.status).toBe(503);
      expect(r.headers['content-type']).toContain('application/problem+json');
      expect(r.body).toMatchObject({ status: 503, detail: 'Serviço indisponível.' });
    });
  });

  describe('guarda global', () => {
    async function acesso(): Promise<string> {
      await cadastrar();
      const r = await logarWeb();
      return (r.body as { tokenAcesso: string }).tokenAcesso;
    }

    it('nega por padrão: rota protegida sem token é 401 problem+json', async () => {
      const r = await http().get('/v1/autenticacao/conta');
      expect(r.status).toBe(401);
      expect(r.headers['content-type']).toContain('application/problem+json');
    });

    it('aceita o token válido e devolve a conta autenticada', async () => {
      const token = await acesso();
      const r = await http().get('/v1/autenticacao/conta').set('Authorization', `Bearer ${token}`);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ id: expect.any(String), nome: 'Maria Ficticia', email: EMAIL });
    });

    it('recusa token adulterado, expirado e de sessão encerrada', async () => {
      const token = await acesso();
      const adulterado = `${token.slice(0, -2)}xx`;
      expect(
        (await http().get('/v1/autenticacao/conta').set('Authorization', `Bearer ${adulterado}`))
          .status,
      ).toBe(401);

      for (const s of sessoes.sessoes.values()) s.encerradaEm = relogio.agora();
      expect(
        (await http().get('/v1/autenticacao/conta').set('Authorization', `Bearer ${token}`)).status,
      ).toBe(401);

      for (const s of sessoes.sessoes.values()) s.encerradaEm = null;
      relogio.avancarMs(15 * 60 * 1000);
      expect(
        (await http().get('/v1/autenticacao/conta').set('Authorization', `Bearer ${token}`)).status,
      ).toBe(401);
    });

    it('esquema diferente de Bearer é recusado', async () => {
      const token = await acesso();
      const r = await http().get('/v1/autenticacao/conta').set('Authorization', `Basic ${token}`);
      expect(r.status).toBe(401);
    });

    it('rotas públicas seguem abertas (saúde) e rota inexistente continua 404', async () => {
      expect((await http().get('/v1/saude')).status).toBe(200);
      expect((await http().get('/v1/nao-existe')).status).toBe(404);
    });
  });

  describe('renovação (R6)', () => {
    async function sessaoWeb(): Promise<{ cookie: string; acesso: string }> {
      await cadastrar();
      const r = await logarWeb();
      return {
        cookie: valorDoCookie(cookieDe(r)),
        acesso: (r.body as { tokenAcesso: string }).tokenAcesso,
      };
    }

    const renovarWeb = (cookie: string | undefined, cabecalhos: Record<string, string> = CSRF) => {
      const req = http().post('/v1/autenticacao/renovar').set(cabecalhos);
      return (cookie ? req.set('Cookie', `corteo_refresh=${cookie}`) : req).send({});
    };

    it('gira o refresh: novo cookie, novo acesso, sem refresh no corpo e sem cache', async () => {
      const { cookie } = await sessaoWeb();
      relogio.avancarMs(60_000);
      const r = await renovarWeb(cookie);

      expect(r.status).toBe(200);
      expect(r.body.tokenAcesso).toEqual(expect.any(String));
      expect(r.body.tokenRenovacao).toBeUndefined();
      expect(r.headers['cache-control']).toBe('no-store');
      const novo = cookieDe(r);
      expect(valorDoCookie(novo)).not.toBe(cookie);
      expect(novo).toContain('HttpOnly');
      expect(novo).toContain('Expires=Thu, 21 Jan 2027 12:00:00 GMT'); // prazo absoluto desde o login
      expect(r.text).not.toContain(valorDoCookie(novo));
    });

    it('reuso do refresh antigo é 401, encerra a sessão e limpa o cookie; o refresh novo e o acesso morrem', async () => {
      const { cookie, acesso } = await sessaoWeb();
      const girado = await renovarWeb(cookie);
      const cookieNovo = valorDoCookie(cookieDe(girado));

      const reuso = await renovarWeb(cookie);
      expect(reuso.status).toBe(401);
      expect(cookieDe(reuso)).toContain('corteo_refresh=;');
      expect([...sessoes.sessoes.values()][0]?.encerradaEm).not.toBeNull();

      expect((await renovarWeb(cookieNovo)).status).toBe(401);
      expect(
        (await http().get('/v1/autenticacao/conta').set('Authorization', `Bearer ${acesso}`))
          .status,
      ).toBe(401);
    });

    it('sem Origin válido ou sem o cabeçalho próprio é 403 e não gira o refresh', async () => {
      const { cookie } = await sessaoWeb();
      for (const cabecalhos of [{}, { Origin: ORIGEM }, { 'X-Corteo-Requisicao': 'web' }] as Array<
        Record<string, string>
      >) {
        const r = await renovarWeb(cookie, cabecalhos);
        expect(r.status).toBe(403);
      }
      expect((await renovarWeb(cookie)).status).toBe(200);
    });

    it('sem cookie, com token desconhecido ou malformado: 401 sem efeito sobre a sessão', async () => {
      await sessaoWeb();
      expect((await renovarWeb(undefined)).status).toBe(401);
      expect((await renovarWeb('A'.repeat(43))).status).toBe(401);
      expect((await renovarWeb('lixo')).status).toBe(401);
      expect([...sessoes.sessoes.values()][0]?.encerradaEm).toBeNull();
    });

    it('modo corpo: refresh no corpo gira e volta no corpo, sem cookie e sem exigir Origin', async () => {
      await cadastrar();
      const login = await http()
        .post('/v1/autenticacao/entrar')
        .send({ email: EMAIL, senha: SENHA, modo: 'corpo' });
      const r = await http()
        .post('/v1/autenticacao/renovar')
        .send({ tokenRenovacao: login.body.tokenRenovacao });

      expect(r.status).toBe(200);
      expect(r.body.tokenRenovacao).toHaveLength(43);
      expect(r.body.tokenRenovacao).not.toBe(login.body.tokenRenovacao);
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(
        (
          await http()
            .post('/v1/autenticacao/renovar')
            .send({ tokenRenovacao: login.body.tokenRenovacao })
        ).status,
      ).toBe(401);
    });

    it('prazo absoluto de 30 dias: refresh de sessão expirada é 401', async () => {
      const { cookie } = await sessaoWeb();
      relogio.avancarMs(30 * 24 * 3600 * 1000);
      expect((await renovarWeb(cookie)).status).toBe(401);
    });
  });

  describe('sair e sessões (R7)', () => {
    const acessoDe = (r: request.Response): string =>
      (r.body as { tokenAcesso: string }).tokenAcesso;
    const auth = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` });
    const AGENTES = {
      chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36',
      safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
    };

    async function logarCom(agente: string, email = EMAIL): Promise<request.Response> {
      return http()
        .post('/v1/autenticacao/entrar')
        .set(CSRF)
        .set('User-Agent', agente)
        .send({ email, senha: SENHA });
    }

    const sairWeb = (cookie: string | undefined, cabecalhos: Record<string, string> = CSRF) => {
      const req = http().post('/v1/autenticacao/sair').set(cabecalhos);
      return (cookie ? req.set('Cookie', `corteo_refresh=${cookie}`) : req).send({});
    };

    beforeEach(async () => {
      await cadastrar();
    });

    it('sair encerra a sessão: 204, limpa o cookie, acesso e refresh deixam de valer na hora', async () => {
      const login = await logarWeb();
      const cookie = valorDoCookie(cookieDe(login));

      const r = await sairWeb(cookie);

      expect(r.status).toBe(204);
      expect(cookieDe(r)).toContain('corteo_refresh=;');
      expect(r.headers['cache-control']).toBe('no-store');
      expect(
        (
          await http()
            .get('/v1/autenticacao/conta')
            .set(auth(acessoDe(login)))
        ).status,
      ).toBe(401);
      const renovacao = await http()
        .post('/v1/autenticacao/renovar')
        .set(CSRF)
        .set('Cookie', `corteo_refresh=${cookie}`)
        .send({});
      expect(renovacao.status).toBe(401);
    });

    it('sair com o banco fora: 503 e o cookie NÃO é limpo (não anuncia sucesso que não houve)', async () => {
      const login = await logarWeb();
      const cookie = valorDoCookie(cookieDe(login));
      vi.spyOn(sessoes, 'encerrarPorRefresh').mockRejectedValue(new BancoIndisponivelError());

      const r = await sairWeb(cookie);

      expect(r.status).toBe(503);
      const setCookie = (r.headers['set-cookie'] ?? []) as unknown as string[];
      expect(setCookie.some((c) => c.startsWith('corteo_refresh='))).toBe(false);
    });

    it('GET conta e GET sessoes levam Cache-Control: no-store', async () => {
      const login = await logarWeb();
      for (const rota of ['conta', 'sessoes']) {
        const r = await http()
          .get(`/v1/autenticacao/${rota}`)
          .set(auth(acessoDe(login)));
        expect(r.status).toBe(200);
        expect(r.headers['cache-control']).toBe('no-store');
      }
    });

    it('sair é idempotente e funciona mesmo com o acesso expirado', async () => {
      const login = await logarWeb();
      const cookie = valorDoCookie(cookieDe(login));
      relogio.avancarMs(2 * 60 * 60 * 1000);

      expect((await sairWeb(cookie)).status).toBe(204);
      expect((await sairWeb(cookie)).status).toBe(204);
      expect((await sairWeb(undefined)).status).toBe(204);
      expect((await sairWeb('lixo')).status).toBe(204);
    });

    it('sem Origin válido ou cabeçalho próprio no modo cookie: 403 e a sessão segue ativa', async () => {
      const login = await logarWeb();
      const cookie = valorDoCookie(cookieDe(login));
      for (const cabecalhos of [{}, { Origin: ORIGEM }, { 'X-Corteo-Requisicao': 'web' }] as Array<
        Record<string, string>
      >) {
        expect((await sairWeb(cookie, cabecalhos)).status).toBe(403);
      }
      expect(
        (
          await http()
            .get('/v1/autenticacao/conta')
            .set(auth(acessoDe(login)))
        ).status,
      ).toBe(200);
    });

    it('modo corpo: sai pelo refresh no corpo, sem cookie', async () => {
      const login = await http()
        .post('/v1/autenticacao/entrar')
        .send({ email: EMAIL, senha: SENHA, modo: 'corpo' });
      const r = await http()
        .post('/v1/autenticacao/sair')
        .send({ tokenRenovacao: login.body.tokenRenovacao });

      expect(r.status).toBe(204);
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(
        (
          await http()
            .get('/v1/autenticacao/conta')
            .set(auth(acessoDe(login)))
        ).status,
      ).toBe(401);
    });

    it('lista as sessões da conta com rótulo grosso, criada em e atual; sem IP nem User-Agent bruto', async () => {
      const a = await logarCom(AGENTES.chrome);
      relogio.avancarMs(5000);
      const b = await logarCom(AGENTES.safari);

      const r = await http()
        .get('/v1/autenticacao/sessoes')
        .set(auth(acessoDe(a)));

      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        itens: [
          {
            id: expect.any(String),
            agente: 'Safari em iOS',
            criadaEm: '2026-12-22T12:00:05.000Z',
            atual: false,
          },
          {
            id: expect.any(String),
            agente: 'Chrome em Windows',
            criadaEm: '2026-12-22T12:00:00.000Z',
            atual: true,
          },
        ],
      });
      expect(r.text).not.toContain('Mozilla');
      expect(r.text).not.toContain('127.0.0.1');
      const deB = await http()
        .get('/v1/autenticacao/sessoes')
        .set(auth(acessoDe(b)));
      expect((deB.body as { itens: Array<{ atual: boolean }> }).itens.map((s) => s.atual)).toEqual([
        true,
        false,
      ]);
    });

    it('lista exige autenticação', async () => {
      expect((await http().get('/v1/autenticacao/sessoes')).status).toBe(401);
      expect((await http().delete('/v1/autenticacao/sessoes/qualquer')).status).toBe(401);
    });

    it('encerrar uma sessão: 204; só ela deixa de valer (acesso na hora e renovação); a outra segue', async () => {
      const a = await logarCom(AGENTES.chrome);
      const b = await logarCom(AGENTES.safari);
      const lista = await http()
        .get('/v1/autenticacao/sessoes')
        .set(auth(acessoDe(a)));
      const deB = (lista.body as { itens: Array<{ id: string; atual: boolean }> }).itens.find(
        (s) => !s.atual,
      );

      const r = await http()
        .delete(`/v1/autenticacao/sessoes/${deB?.id}`)
        .set(auth(acessoDe(a)));

      expect(r.status).toBe(204);
      expect(
        (
          await http()
            .get('/v1/autenticacao/conta')
            .set(auth(acessoDe(b)))
        ).status,
      ).toBe(401);
      const renovacaoB = await http()
        .post('/v1/autenticacao/renovar')
        .set(CSRF)
        .set('Cookie', `corteo_refresh=${valorDoCookie(cookieDe(b))}`)
        .send({});
      expect(renovacaoB.status).toBe(401);
      expect(
        (
          await http()
            .get('/v1/autenticacao/conta')
            .set(auth(acessoDe(a)))
        ).status,
      ).toBe(200);
      const depois = await http()
        .get('/v1/autenticacao/sessoes')
        .set(auth(acessoDe(a)));
      expect((depois.body as { itens: unknown[] }).itens).toHaveLength(1);
    });

    it('sessão de outra conta, inexistente ou id inválido: 404 idêntico, sem efeito', async () => {
      const outroEmail = 'outra.conta@exemplo.invalid';
      await cadastrar({ email: outroEmail });
      const dela = await logarCom(AGENTES.chrome, outroEmail);
      const minha = await logarCom(AGENTES.chrome);
      const idDela = [...sessoes.sessoes.values()].find(
        (s) => s.contaId !== [...contas.contas.values()].find((c) => c.email === EMAIL)?.id,
      )?.id;

      const respostas = await Promise.all(
        [idDela, '33333333-3333-4333-8333-333333333333', 'nao-e-uuid'].map((id) =>
          http()
            .delete(`/v1/autenticacao/sessoes/${id}`)
            .set(auth(acessoDe(minha))),
        ),
      );

      for (const r of respostas) {
        expect(r.status).toBe(404);
        expect(r.headers['content-type']).toContain('application/problem+json');
        expect(r.body).toMatchObject({ detail: 'Sessão não encontrada.' });
      }
      expect(
        (
          await http()
            .get('/v1/autenticacao/conta')
            .set(auth(acessoDe(dela)))
        ).status,
      ).toBe(200);
    });

    it('sair, listar e encerrar sessões não escrevem e-mail, senha, token, cookie nem agente bruto no log (R10)', async () => {
      capturarLog();
      const a = await logarCom(AGENTES.chrome);
      const b = await logarCom(AGENTES.safari);
      const cookieA = valorDoCookie(cookieDe(a));
      const cookieB = valorDoCookie(cookieDe(b));
      const lista = await http()
        .get('/v1/autenticacao/sessoes')
        .set(auth(acessoDe(a)));
      const outra = (lista.body as { itens: Array<{ id: string; atual: boolean }> }).itens.find(
        (s) => !s.atual,
      );
      await http()
        .delete(`/v1/autenticacao/sessoes/${outra?.id}`)
        .set(auth(acessoDe(a)));
      await http()
        .delete('/v1/autenticacao/sessoes/nao-e-uuid')
        .set(auth(acessoDe(a)));
      await sairWeb(cookieA);
      await sairWeb(cookieB);
      const log = saida.join('');
      vi.restoreAllMocks();

      const proibidos = [
        EMAIL,
        SENHA,
        cookieA,
        cookieB,
        acessoDe(a),
        acessoDe(b),
        AGENTES.chrome,
        AGENTES.safari,
        '127.0.0.1',
      ];
      for (const proibido of proibidos) expect(log).not.toContain(proibido);
      expect(log).toContain('/v1/autenticacao/sair');
    });
  });

  describe('limite de tentativas (R8)', () => {
    const entrarDe = (email: string, senha: string, ip?: string) => {
      const req = http().post('/v1/autenticacao/entrar').set(CSRF);
      return (ip ? req.set('X-Forwarded-For', ip) : req).send({ email, senha });
    };

    beforeEach(async () => {
      await cadastrar();
    });

    it('5 falhas dão 401; a 6ª dá 429 problem+json com Retry-After, mesmo com a senha certa', async () => {
      for (let i = 0; i < 5; i += 1)
        expect((await entrarDe(EMAIL, 'Errada#1234')).status).toBe(401);

      const r = await entrarDe(EMAIL, SENHA);

      expect(r.status).toBe(429);
      expect(r.headers['content-type']).toContain('application/problem+json');
      expect(r.headers['retry-after']).toBe('900');
      expect(r.body).toMatchObject({
        status: 429,
        detail: 'Muitas tentativas. Tente novamente mais tarde.',
      });
      expect(r.headers['set-cookie']).toBeUndefined();
    });

    it('conta inexistente recebe o mesmo 429 e o mesmo Retry-After da existente', async () => {
      for (let i = 0; i < 5; i += 1) {
        await entrarDe(EMAIL, 'Errada#1234');
        await entrarDe('ninguem@exemplo.invalid', 'Errada#1234');
      }
      const existente = await entrarDe(EMAIL, 'Errada#1234');
      const inexistente = await entrarDe('ninguem@exemplo.invalid', 'Errada#1234');

      expect(existente.status).toBe(429);
      expect(inexistente.status).toBe(429);
      expect(inexistente.headers['retry-after']).toBe(existente.headers['retry-after']);
      const neutro = (r: request.Response): unknown =>
        Object.fromEntries(
          Object.entries(r.body as Record<string, unknown>).filter(([c]) => c !== 'correlationId'),
        );
      expect(neutro(inexistente)).toEqual(neutro(existente));
    });

    it('Retry-After diminui com o tempo e o login volta após o bloqueio', async () => {
      for (let i = 0; i < 6; i += 1) await entrarDe(EMAIL, 'Errada#1234');
      relogio.avancarMs(5 * 60 * 1000);
      expect((await entrarDe(EMAIL, SENHA)).headers['retry-after']).toBe('600');
      relogio.avancarMs(10 * 60 * 1000);
      expect((await entrarDe(EMAIL, SENHA)).status).toBe(200);
    });

    it('por padrão `X-Forwarded-For` é ignorado (trust proxy desligado): trocar o cabeçalho não escapa do limite', async () => {
      for (let i = 0; i < 5; i += 1) await entrarDe(EMAIL, 'Errada#1234', `198.51.100.${i + 1}`);
      expect((await entrarDe(EMAIL, SENHA, '198.51.100.200')).status).toBe(429);
    });

    it('cadastro: 5 respostas 409 por origem bloqueiam a 6ª tentativa (429), inclusive com e-mail novo', async () => {
      for (let i = 0; i < 5; i += 1) expect((await cadastrar()).status).toBe(409);

      const r = await cadastrar({ email: 'novo.cadastro@exemplo.invalid' });

      expect(r.status).toBe(429);
      expect(r.headers['retry-after']).toBe('900');
      expect(contas.contas.size).toBe(1);
    });

    it('cadastros bem-sucedidos e 400 não contam para o limite do cadastro', async () => {
      for (let i = 0; i < 8; i += 1) {
        expect((await cadastrar({ email: `pessoa${i}@exemplo.invalid` })).status).toBe(201);
        expect((await cadastrar({ senha: 'fraca' })).status).toBe(400);
      }
    });

    it('o limite não escreve e-mail, IP, senha nem chave no log', async () => {
      capturarLog();
      for (let i = 0; i < 6; i += 1) await entrarDe(EMAIL, SENHA + 'x');
      const log = saida.join('');
      vi.restoreAllMocks();

      for (const proibido of [EMAIL, SENHA, '127.0.0.1']) expect(log).not.toContain(proibido);
    });
  });

  describe('CORS com credenciais', () => {
    it('preflight da origem da web permite POST, credenciais e o cabeçalho próprio', async () => {
      const r = await http().options('/v1/autenticacao/entrar').set({
        Origin: ORIGEM,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,x-corteo-requisicao',
      });

      expect(r.headers['access-control-allow-origin']).toBe(ORIGEM);
      expect(r.headers['access-control-allow-credentials']).toBe('true');
      expect(r.headers['access-control-allow-methods']).toContain('POST');
      expect(r.headers['access-control-allow-methods']).toContain('DELETE');
      expect(r.headers['access-control-allow-methods']).toContain('PATCH');
      expect(r.headers['access-control-allow-headers']?.toLowerCase()).toContain(
        'x-corteo-requisicao',
      );
      expect(r.headers['access-control-allow-headers']?.toLowerCase()).toContain('x-barbearia');
    });

    it('origem diferente não recebe cabeçalhos CORS', async () => {
      const r = await http()
        .options('/v1/autenticacao/entrar')
        .set({ Origin: 'http://evil.invalid', 'Access-Control-Request-Method': 'POST' });
      expect(r.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('vazamento em logs (R10)', () => {
    it('cadastro, login, renovação e falhas não escrevem e-mail, senha nem tokens no log', async () => {
      capturarLog();
      await cadastrar();
      const login = await logarWeb();
      const cookie = valorDoCookie(cookieDe(login));
      await logarWeb(EMAIL, `${SENHA}-errada`);
      await logarWeb('ninguem@exemplo.invalid', SENHA);
      await cadastrar();
      const renovada = await http()
        .post('/v1/autenticacao/renovar')
        .set(CSRF)
        .set('Cookie', `corteo_refresh=${cookie}`)
        .send({});
      await http()
        .post('/v1/autenticacao/renovar')
        .set(CSRF)
        .set('Cookie', `corteo_refresh=${cookie}`)
        .send({});
      await http()
        .get('/v1/autenticacao/conta')
        .set('Authorization', `Bearer ${login.body.tokenAcesso}`);
      const log = saida.join('');
      vi.restoreAllMocks();

      const proibidos = [
        SENHA,
        EMAIL,
        encodeURIComponent(EMAIL),
        'ninguem@exemplo.invalid',
        cookie,
        valorDoCookie(cookieDe(renovada)),
        login.body.tokenAcesso as string,
      ];
      for (const proibido of proibidos) expect(log).not.toContain(proibido);
      expect(log).toContain('/v1/autenticacao/entrar');
    });
  });
});
