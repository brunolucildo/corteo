import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { AppModule } from '../../../app.module.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import { Relogio } from '../../../shared/relogio.js';
import { HashSenha } from '../application/portas.js';
import { VERSOES_ATUAIS } from '../domain/consentimento.js';
import { RepositorioSessao } from '../domain/repositorios.js';
import { HashSenhaArgon2 } from './hash-senha-argon2.js';

const ORIGEM = 'http://127.0.0.1:3200';
const CSRF = { Origin: ORIGEM, 'X-Corteo-Requisicao': 'web' };
const SENHA = 'SenhaFicticia#2026';

/** Mede, durante o Argon2, quantas conexões do papel da aplicação estão "idle in transaction". */
class HashSenhaObservada extends HashSenhaArgon2 {
  readonly transacoesAbertas: number[] = [];
  observando = false;
  constructor(private readonly sonda: pg.Pool) {
    super();
  }
  private async registrar(): Promise<void> {
    if (!this.observando) return;
    const r = await this.sonda.query<{ total: number }>(
      `select count(*)::int as total from pg_stat_activity
        where usename = 'corteo_app' and state in ('idle in transaction', 'active')
          and pid <> pg_backend_pid()`,
    );
    this.transacoesAbertas.push(r.rows[0]?.total ?? -1);
  }
  override async gerar(senha: string): Promise<string> {
    await this.registrar();
    return super.gerar(senha);
  }
  override async verificar(senha: string, hash: string): Promise<boolean> {
    await this.registrar();
    return super.verificar(senha, hash);
  }
}

let contadorIp = 0;
/** IP fictício (faixa 198.18/15, reservada para teste) único por chamada: o limite é por e-mail + IP. */
function ipUnico(): string {
  contadorIp += 1;
  return `198.18.${Math.floor(contadorIp / 250) % 250}.${(contadorIp % 250) + 1}`;
}

function emailUnico(): string {
  return `conta.${randomUUID()}@exemplo.invalid`;
}

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.floor(ordenados.length / 2)] ?? 0;
}

describe('identidade-acesso (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  let app: INestApplication;
  let poolApp: pg.Pool;
  let hash: HashSenhaObservada;
  const relogio = new RelogioFixo();
  const anterior = { ...process.env };

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    poolApp = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
    poolApp.on('error', () => undefined);
    hash = new HashSenhaObservada(ambiente.poolAdmin);
    process.env['DATABASE_URL'] = ambiente.urlApp;
    process.env['JWT_SEGREDO'] = 'segredo-jwt-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['WEB_ORIGEM'] = ORIGEM;
    process.env['LIMITE_SEGREDO'] = 'limite-segredo-ficticio-de-teste-com-mais-de-32-bytes';
    // Os testes escolhem o IP pelo `X-Forwarded-For` (um salto confiável).
    process.env['TRUST_PROXY'] = '1';
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Relogio)
      .useValue(relogio)
      .overrideProvider(HashSenha)
      .useValue(hash)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await poolApp?.end();
    for (const chave of [
      'DATABASE_URL',
      'JWT_SEGREDO',
      'WEB_ORIGEM',
      'LIMITE_SEGREDO',
      'TRUST_PROXY',
    ]) {
      const antes = anterior[chave];
      if (antes === undefined) delete process.env[chave];
      else process.env[chave] = antes;
    }
    await ambiente?.parar();
  });

  const http = () => request(app.getHttpServer());

  const cadastrar = (email: string, senha = SENHA, ip = ipUnico()) =>
    http().post('/v1/autenticacao/cadastro').set('X-Forwarded-For', ip).send({
      nome: 'Pessoa Ficticia',
      email,
      senha,
      termosVersao: VERSOES_ATUAIS.termos,
      privacidadeVersao: VERSOES_ATUAIS.privacidade,
    });

  const entrar = (email: string, senha = SENHA, ip = ipUnico(), agente?: string) =>
    http()
      .post('/v1/autenticacao/entrar')
      .set(CSRF)
      .set('X-Forwarded-For', ip)
      .set('User-Agent', agente ?? 'node-superagent')
      .send({ email, senha });

  const cookieDe = (r: request.Response): string => {
    const lista = r.headers['set-cookie'] as unknown as string[];
    const linha = lista.find((c) => c.startsWith('corteo_refresh='));
    if (!linha) throw new Error('sem cookie');
    return linha.split(';')[0]!.slice('corteo_refresh='.length);
  };

  const renovar = (cookie: string) =>
    http()
      .post('/v1/autenticacao/renovar')
      .set(CSRF)
      .set('Cookie', `corteo_refresh=${cookie}`)
      .send({});

  async function novaSessao(): Promise<{
    email: string;
    cookie: string;
    acesso: string;
    contaId: string;
  }> {
    const email = emailUnico();
    const cadastro = await cadastrar(email);
    const login = await entrar(email);
    return {
      email,
      cookie: cookieDe(login),
      acesso: (login.body as { tokenAcesso: string }).tokenAcesso,
      contaId: (cadastro.body as { id: string }).id,
    };
  }

  describe('esquema e privilégios', () => {
    it('as tabelas globais passam na verificação de catálogo (lista explícita, sem RLS)', async () => {
      expect(await auditarCatalogo(ambiente.poolAdmin)).toEqual([]);
    });

    it('corteo_app só lê e insere em conta e consentimento; nunca altera, apaga nem trunca', async () => {
      const { contaId } = await novaSessao();
      const negados = [
        `update conta set nome = 'x' where id = '${contaId}'`,
        'delete from conta',
        'truncate conta cascade',
        `update consentimento set versao = 'x'`,
        'delete from consentimento',
        `update sessao set agente = 'x'`,
        'delete from sessao',
        `update sessao_refresh set hash = 'x'`,
        'delete from sessao_refresh',
        'truncate limite_tentativa',
        `update limite_tentativa set escopo = 'x'`,
      ];
      for (const comando of negados) {
        await expect(poolApp.query(comando), comando).rejects.toMatchObject({ code: '42501' });
      }
      // Exceções deliberadas: encerrar a sessão e marcar o refresh como usado.
      await expect(poolApp.query('update sessao set encerrada_em = null')).resolves.toBeDefined();
      await expect(
        poolApp.query('update sessao_refresh set usado_em = usado_em'),
      ).resolves.toBeDefined();
      // O limite é a única tabela em que a aplicação também apaga (zera no sucesso).
      await expect(
        poolApp.query(`delete from limite_tentativa where chave = repeat('0', 64)`),
      ).resolves.toBeDefined();
    });

    it('PUBLIC não tem acesso às tabelas de identidade', async () => {
      const r = await ambiente.poolAdmin.query<{ tabela: string }>(
        `select table_name as tabela from information_schema.role_table_grants
          where grantee = 'PUBLIC' and table_schema = 'public'
            and table_name in ('conta', 'consentimento', 'sessao', 'sessao_refresh', 'limite_tentativa')`,
      );
      expect(r.rows).toEqual([]);
    });
  });

  describe('cadastro (R1, R2, R3)', () => {
    it('grava conta com e-mail normalizado, hash Argon2id e os dois aceites com data e versão', async () => {
      const email = emailUnico();
      const r = await cadastrar(email.toUpperCase());
      expect(r.status).toBe(201);

      const conta = await ambiente.poolAdmin.query(
        'select id, nome, email, senha_hash, criada_em from conta where id = $1',
        [r.body.id],
      );
      expect(conta.rows[0]).toMatchObject({ nome: 'Pessoa Ficticia', email });
      expect(conta.rows[0].senha_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(conta.rows[0].criada_em).toEqual(relogio.agora());

      const aceites = await ambiente.poolAdmin.query(
        'select documento, versao, aceito_em from consentimento where conta_id = $1 order by documento',
        [r.body.id],
      );
      expect(aceites.rows).toEqual([
        {
          documento: 'privacidade',
          versao: VERSOES_ATUAIS.privacidade,
          aceito_em: relogio.agora(),
        },
        { documento: 'termos', versao: VERSOES_ATUAIS.termos, aceito_em: relogio.agora() },
      ]);

      const tudo = await ambiente.poolAdmin.query<{ achados: number }>(
        `select count(*)::int as achados from conta where conta::text like '%' || $1 || '%'`,
        [SENHA],
      );
      expect(tudo.rows[0]?.achados).toBe(0);
    });

    it('e-mail duplicado: 409, nada parcial gravado e o pool segue saudável', async () => {
      const email = emailUnico();
      expect((await cadastrar(email)).status).toBe(201);
      const antes = await ambiente.poolAdmin.query<{ c: number; k: number }>(
        'select (select count(*)::int from conta) as c, (select count(*)::int from consentimento) as k',
      );

      const repetido = await cadastrar(email);

      expect(repetido.status).toBe(409);
      expect(repetido.body.erros).toEqual([{ campo: 'email', mensagem: 'E-mail já cadastrado.' }]);
      const depois = await ambiente.poolAdmin.query<{ c: number; k: number }>(
        'select (select count(*)::int from conta) as c, (select count(*)::int from consentimento) as k',
      );
      expect(depois.rows[0]).toEqual(antes.rows[0]);
      expect((await cadastrar(emailUnico())).status).toBe(201);
    });

    it('cinco cadastros simultâneos do mesmo e-mail: um 201 e quatro 409, nenhum 5xx', async () => {
      const email = emailUnico();
      const respostas = await Promise.all(Array.from({ length: 5 }, () => cadastrar(email)));
      expect(respostas.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    });

    it('12 cadastros simultâneos de e-mail existente, mesma origem: no máximo 5 respostas 409, o resto 429', async () => {
      const { email } = await novaSessao();
      const ip = '198.19.0.77';
      const respostas = await Promise.all(
        Array.from({ length: 12 }, () => cadastrar(email, SENHA, ip)),
      );
      const status = respostas.map((r) => r.status);
      expect(status.filter((s) => s === 409).length).toBeLessThanOrEqual(5);
      expect(status.filter((s) => s === 409).length + status.filter((s) => s === 429).length).toBe(
        12,
      );
      expect(status.filter((s) => s === 429).length).toBeGreaterThanOrEqual(7);
    });

    it('o Argon2 roda FORA da transação: nenhuma conexão da aplicação aberta durante o hash', async () => {
      hash.transacoesAbertas.length = 0;
      hash.observando = true;
      try {
        await cadastrar(emailUnico());
      } finally {
        hash.observando = false;
      }
      expect(hash.transacoesAbertas).toEqual([0]);
    });
  });

  describe('login e guarda com banco real (R4)', () => {
    it('abre sessão com rótulo grosso do agente, guarda só o SHA-256 do refresh e autentica', async () => {
      const email = emailUnico();
      const cadastro = await cadastrar(email);
      const login = await http()
        .post('/v1/autenticacao/entrar')
        .set(CSRF)
        .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36')
        .send({ email, senha: SENHA });
      expect(login.status).toBe(200);
      const cookie = cookieDe(login);

      const sessao = await ambiente.poolAdmin.query(
        'select agente, criada_em, expira_em, encerrada_em from sessao where conta_id = $1',
        [cadastro.body.id],
      );
      expect(sessao.rows).toHaveLength(1);
      expect(sessao.rows[0]).toMatchObject({ agente: 'Chrome em Windows', encerrada_em: null });
      expect(sessao.rows[0].expira_em.getTime() - sessao.rows[0].criada_em.getTime()).toBe(
        30 * 24 * 3600 * 1000,
      );

      const refresh = await ambiente.poolAdmin.query<{ hash: string }>(
        'select hash from sessao_refresh where sessao_id = (select id from sessao where conta_id = $1)',
        [cadastro.body.id],
      );
      expect(refresh.rows.map((l) => l.hash)).toEqual([
        createHash('sha256').update(cookie).digest('hex'),
      ]);

      const eu = await http()
        .get('/v1/autenticacao/conta')
        .set('Authorization', `Bearer ${login.body.tokenAcesso}`);
      expect(eu.body).toEqual({ id: cadastro.body.id, nome: 'Pessoa Ficticia', email });
    });

    it('a verificação da senha roda FORA da transação', async () => {
      const { email } = await novaSessao();
      hash.transacoesAbertas.length = 0;
      hash.observando = true;
      try {
        await entrar(email);
      } finally {
        hash.observando = false;
      }
      expect(hash.transacoesAbertas).toEqual([0]);
    });

    it('senha errada e e-mail inexistente respondem igual', async () => {
      const { email } = await novaSessao();
      const a = await entrar(email, 'Errada#9999');
      const b = await entrar(emailUnico(), 'Errada#9999');
      expect(a.status).toBe(401);
      expect(b.status).toBe(401);
      expect(a.body.detail).toBe(b.body.detail);
    });

    it('R5: razão entre medianas de tempo (conta existente x inexistente) ≤ 1,5 em 20 amostras', async () => {
      const { email } = await novaSessao();
      const comConta: number[] = [];
      const semConta: number[] = [];
      for (let i = 0; i < 2; i += 1) {
        await entrar(email, 'Errada#9999');
        await entrar(emailUnico(), 'Errada#9999');
      }
      for (let i = 0; i < 20; i += 1) {
        let t = process.hrtime.bigint();
        await entrar(email, 'Errada#9999');
        comConta.push(Number(process.hrtime.bigint() - t) / 1e6);
        t = process.hrtime.bigint();
        await entrar(emailUnico(), 'Errada#9999');
        semConta.push(Number(process.hrtime.bigint() - t) / 1e6);
      }
      const razao = mediana(comConta) / mediana(semConta);
      expect(razao, `razão ${razao.toFixed(2)}`).toBeLessThanOrEqual(1.5);
      expect(razao).toBeGreaterThanOrEqual(1 / 1.5);
    });

    it('sessão de outra conta não aparece: leitura por PK sempre filtra por conta_id', async () => {
      const a = await novaSessao();
      const b = await novaSessao();
      const sessaoA = await ambiente.poolAdmin.query<{ id: string }>(
        'select id from sessao where conta_id = $1',
        [a.contaId],
      );
      const repo = app.get(RepositorioSessao);
      const id = sessaoA.rows[0]!.id;
      expect(await repo.buscarPorId(id, a.contaId)).toMatchObject({ id, contaId: a.contaId });
      expect(await repo.buscarPorId(id, b.contaId)).toBeUndefined();
    });
  });

  describe('refresh (R6)', () => {
    it('gira: o refresh antigo fica usado, o novo vale e o prazo absoluto não muda', async () => {
      const { cookie, contaId } = await novaSessao();
      const r = await renovar(cookie);
      expect(r.status).toBe(200);
      const novo = cookieDe(r);

      const linhas = await ambiente.poolAdmin.query<{ hash: string; usado: boolean }>(
        `select hash, usado_em is not null as usado from sessao_refresh
          where sessao_id = (select id from sessao where conta_id = $1)`,
        [contaId],
      );
      const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
      expect(Object.fromEntries(linhas.rows.map((l) => [l.hash, l.usado]))).toEqual({
        [sha(cookie)]: true,
        [sha(novo)]: false,
      });
      expect((await renovar(novo)).status).toBe(200);
    });

    it('reuso: 401 e a sessão CONTINUA encerrada no banco (efeito confirmado antes do 401)', async () => {
      const { cookie, contaId, acesso } = await novaSessao();
      const girado = cookieDe(await renovar(cookie));

      const reuso = await renovar(cookie);

      expect(reuso.status).toBe(401);
      const sessao = await ambiente.poolAdmin.query<{ encerrada: boolean }>(
        'select encerrada_em is not null as encerrada from sessao where conta_id = $1',
        [contaId],
      );
      expect(sessao.rows[0]?.encerrada).toBe(true);
      expect((await renovar(girado)).status).toBe(401);
      expect(
        (await http().get('/v1/autenticacao/conta').set('Authorization', `Bearer ${acesso}`))
          .status,
      ).toBe(401);
    });

    it('duas renovações simultâneas do mesmo refresh: uma passa, a outra é reuso e encerra a sessão', async () => {
      const { cookie, contaId } = await novaSessao();

      const [a, b] = await Promise.all([renovar(cookie), renovar(cookie)]);

      expect([a.status, b.status].sort()).toEqual([200, 401]);
      const vencedora = a.status === 200 ? a : b;
      const sessao = await ambiente.poolAdmin.query<{ encerrada: boolean }>(
        'select encerrada_em is not null as encerrada from sessao where conta_id = $1',
        [contaId],
      );
      expect(sessao.rows[0]?.encerrada).toBe(true);
      expect((await renovar(cookieDe(vencedora))).status).toBe(401);
    });

    it('token desconhecido: 401 sem efeito sobre nenhuma sessão', async () => {
      const { cookie, contaId } = await novaSessao();
      expect((await renovar('A'.repeat(43))).status).toBe(401);
      const sessao = await ambiente.poolAdmin.query<{ encerrada: boolean }>(
        'select encerrada_em is not null as encerrada from sessao where conta_id = $1',
        [contaId],
      );
      expect(sessao.rows[0]?.encerrada).toBe(false);
      expect((await renovar(cookie)).status).toBe(200);
    });

    it('sessão expirada pelo relógio: refresh recusado (prazo de 30 dias absoluto)', async () => {
      const { cookie } = await novaSessao();
      relogio.avancarMs(31 * 24 * 3600 * 1000);
      try {
        expect((await renovar(cookie)).status).toBe(401);
      } finally {
        relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      }
    });
  });

  describe('sair e sessões (R7), com duas contas', () => {
    const auth = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` });
    const sessoesDe = (token: string) => http().get('/v1/autenticacao/sessoes').set(auth(token));

    async function idsDaConta(contaId: string): Promise<string[]> {
      const r = await ambiente.poolAdmin.query<{ id: string }>(
        'select id from sessao where conta_id = $1 order by criada_em, id',
        [contaId],
      );
      return r.rows.map((l) => l.id);
    }

    it('repositório: listar e encerrar sempre filtram por conta_id (duas contas)', async () => {
      const a = await novaSessao();
      const b = await novaSessao();
      const repo = app.get(RepositorioSessao);
      const [idA] = await idsDaConta(a.contaId);
      const [idB] = await idsDaConta(b.contaId);

      expect((await repo.listarAtivas(a.contaId, relogio.agora())).map((s) => s.id)).toEqual([idA]);
      expect(await repo.encerrar(idB!, a.contaId, relogio.agora())).toBe('inexistente');
      const [linhaB] = await ambiente.poolAdmin
        .query<{ encerrada: boolean }>(
          'select encerrada_em is not null as encerrada from sessao where id = $1',
          [idB],
        )
        .then((r) => r.rows);
      expect(linhaB?.encerrada).toBe(false);
      expect(await repo.encerrar(idA!, a.contaId, relogio.agora())).toBe('encerrada');
      expect(await repo.listarAtivas(a.contaId, relogio.agora())).toEqual([]);
    });

    it('lista só as sessões da própria conta; a de outra conta é 404 ao encerrar e segue ativa', async () => {
      const a = await novaSessao();
      const b = await novaSessao();
      const lista = await sessoesDe(a.acesso);
      expect(lista.status).toBe(200);
      expect((lista.body as { itens: unknown[] }).itens).toHaveLength(1);
      expect(lista.body.itens[0]).toMatchObject({ atual: true });

      const [idB] = await idsDaConta(b.contaId);
      const r = await http().delete(`/v1/autenticacao/sessoes/${idB}`).set(auth(a.acesso));

      expect(r.status).toBe(404);
      expect((await http().get('/v1/autenticacao/conta').set(auth(b.acesso))).status).toBe(200);
      expect((await renovar(b.cookie)).status).toBe(200);
    });

    it('encerrar uma de duas sessões da mesma conta: só ela deixa de valer e de renovar', async () => {
      const a = await novaSessao();
      const segunda = await entrar(a.email, SENHA, ipUnico(), 'Mozilla/5.0 (iPhone) Safari/604.1');
      const acesso2 = (segunda.body as { tokenAcesso: string }).tokenAcesso;
      const cookie2 = cookieDe(segunda);
      const lista = await sessoesDe(a.acesso);
      expect((lista.body as { itens: unknown[] }).itens).toHaveLength(2);
      const alvo = (
        lista.body as { itens: Array<{ id: string; atual: boolean; agente: string }> }
      ).itens.find((s) => !s.atual);
      expect(alvo?.agente).toBe('Safari em iOS');

      expect(
        (await http().delete(`/v1/autenticacao/sessoes/${alvo?.id}`).set(auth(a.acesso))).status,
      ).toBe(204);

      expect((await http().get('/v1/autenticacao/conta').set(auth(acesso2))).status).toBe(401);
      expect((await renovar(cookie2)).status).toBe(401);
      expect((await http().get('/v1/autenticacao/conta').set(auth(a.acesso))).status).toBe(200);
      expect((await renovar(a.cookie)).status).toBe(200);
    });

    it('sair (idempotente): encerra no banco, invalida o acesso na hora e repetir é 204', async () => {
      const a = await novaSessao();
      const b = await novaSessao();
      const sair = (cookie: string) =>
        http()
          .post('/v1/autenticacao/sair')
          .set(CSRF)
          .set('Cookie', `corteo_refresh=${cookie}`)
          .send({});

      expect((await sair(a.cookie)).status).toBe(204);
      expect((await sair(a.cookie)).status).toBe(204);

      expect((await http().get('/v1/autenticacao/conta').set(auth(a.acesso))).status).toBe(401);
      expect((await renovar(a.cookie)).status).toBe(401);
      const r = await ambiente.poolAdmin.query<{ encerrada: boolean }>(
        'select encerrada_em is not null as encerrada from sessao where conta_id = $1',
        [a.contaId],
      );
      expect(r.rows.every((l) => l.encerrada)).toBe(true);
      expect((await http().get('/v1/autenticacao/conta').set(auth(b.acesso))).status).toBe(200);
    });

    it('sair funciona com o acesso expirado (o relógio passa de 15 min, o refresh basta)', async () => {
      const a = await novaSessao();
      relogio.avancarMs(2 * 60 * 60 * 1000);
      try {
        const r = await http()
          .post('/v1/autenticacao/sair')
          .set(CSRF)
          .set('Cookie', `corteo_refresh=${a.cookie}`)
          .send({});
        expect(r.status).toBe(204);
        const banco = await ambiente.poolAdmin.query<{ encerrada: boolean }>(
          'select encerrada_em is not null as encerrada from sessao where conta_id = $1',
          [a.contaId],
        );
        expect(banco.rows[0]?.encerrada).toBe(true);
      } finally {
        relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      }
    });

    it('sessão expirada não aparece na lista', async () => {
      const a = await novaSessao();
      relogio.avancarMs(31 * 24 * 3600 * 1000);
      try {
        expect(await app.get(RepositorioSessao).listarAtivas(a.contaId, relogio.agora())).toEqual(
          [],
        );
      } finally {
        relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      }
    });
  });

  describe('limite de tentativas (R8)', () => {
    const IP = '198.19.0.10';

    it('login: 5 falhas, 6ª é 429 antes do Argon2 (mesmo com a senha certa); a chave no banco é só HMAC', async () => {
      const { email } = await novaSessao();
      for (let i = 0; i < 5; i += 1)
        expect((await entrar(email, 'Errada#9999', IP)).status).toBe(401);
      hash.transacoesAbertas.length = 0;
      hash.observando = true;
      const bloqueada = await entrar(email, SENHA, IP);
      hash.observando = false;

      expect(bloqueada.status).toBe(429);
      expect(bloqueada.headers['retry-after']).toBe('900');
      expect(hash.transacoesAbertas).toEqual([]); // nenhum Argon2 foi chamado
      const linhas = await ambiente.poolAdmin.query<{
        chave: string;
        escopo: string;
        falhas: number;
      }>(
        `select chave, escopo, falhas from limite_tentativa where escopo = 'login' and falhas >= 6`,
      );
      expect(linhas.rows).toHaveLength(1);
      expect(linhas.rows[0]?.chave).toMatch(/^[0-9a-f]{64}$/);
      const tudo = await ambiente.poolAdmin.query<{ achados: number }>(
        `select count(*)::int as achados from limite_tentativa
          where limite_tentativa::text like '%' || $1 || '%' or limite_tentativa::text like '%' || $2 || '%'`,
        [email, IP],
      );
      expect(tudo.rows[0]?.achados).toBe(0);
    });

    it('conta inexistente recebe o mesmo 429 e o mesmo Retry-After; outro IP não é afetado', async () => {
      const { email } = await novaSessao();
      const fantasma = emailUnico();
      const ip = '198.19.0.11';
      for (let i = 0; i < 5; i += 1) {
        await entrar(email, 'Errada#9999', ip);
        await entrar(fantasma, 'Errada#9999', ip);
      }
      const a = await entrar(email, SENHA, ip);
      const b = await entrar(fantasma, SENHA, ip);

      expect([a.status, b.status]).toEqual([429, 429]);
      expect(b.headers['retry-after']).toBe(a.headers['retry-after']);
      expect(b.body.detail).toBe(a.body.detail);
      expect((await entrar(email, SENHA, '198.19.0.12')).status).toBe(200);
    });

    it('o bloqueio expira em 15 min (RelogioFixo) e o sucesso zera o contador', async () => {
      const { email } = await novaSessao();
      const ip = '198.19.0.13';
      for (let i = 0; i < 6; i += 1) await entrar(email, 'Errada#9999', ip);
      try {
        relogio.avancarMs(5 * 60 * 1000);
        const durante = await entrar(email, SENHA, ip);
        expect(durante.status).toBe(429);
        expect(durante.headers['retry-after']).toBe('600');

        relogio.avancarMs(10 * 60 * 1000);
        expect((await entrar(email, SENHA, ip)).status).toBe(200); // sucesso zera
        for (let i = 0; i < 5; i += 1)
          expect((await entrar(email, 'Errada#9999', ip)).status).toBe(401);
        expect((await entrar(email, 'Errada#9999', ip)).status).toBe(429);
      } finally {
        relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      }
    });

    it('falhas fora da janela de 15 min não acumulam', async () => {
      const { email } = await novaSessao();
      const ip = '198.19.0.14';
      try {
        for (let i = 0; i < 4; i += 1) await entrar(email, 'Errada#9999', ip);
        relogio.avancarMs(15 * 60 * 1000 + 1000);
        for (let i = 0; i < 5; i += 1)
          expect((await entrar(email, 'Errada#9999', ip)).status).toBe(401);
        expect((await entrar(email, SENHA, ip)).status).toBe(429);
      } finally {
        relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      }
    });

    it('cadastro: 5 respostas 409 por origem em 15 min; a 6ª tentativa é 429 e expira em 15 min', async () => {
      const { email } = await novaSessao();
      const ip = '198.19.0.15';
      for (let i = 0; i < 5; i += 1) expect((await cadastrar(email, SENHA, ip)).status).toBe(409);
      const r = await cadastrar(emailUnico(), SENHA, ip);
      expect(r.status).toBe(429);
      expect(r.headers['retry-after']).toBe('900');
      try {
        relogio.avancarMs(15 * 60 * 1000);
        expect((await cadastrar(emailUnico(), SENHA, ip)).status).toBe(201);
      } finally {
        relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
      }
    });
  });

  describe('banco indisponível (503 em ponto único)', () => {
    it('login e cadastro devolvem 503 problem+json depois que o banco cai, sem vazar detalhe', async () => {
      const uri = ambiente.urlApp;
      await ambiente.contenedor.stop();

      const inicio = Date.now();
      const login = await entrar(emailUnico());
      const cadastro = await cadastrar(emailUnico());

      expect(Date.now() - inicio).toBeLessThan(8000);
      for (const r of [login, cadastro]) {
        expect(r.status).toBe(503);
        expect(r.headers['content-type']).toContain('application/problem+json');
        expect(r.body).toMatchObject({ status: 503, detail: 'Serviço indisponível.' });
        expect(r.text).not.toContain(uri);
        expect(r.text).not.toContain('corteo_app');
      }
    });
  });
});
