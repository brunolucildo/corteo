import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import { EnviadorEmailMemoria } from '../../../../test/identidade-dubles.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { auditarCatalogo } from '../../../../test/verificar-catalogo.js';
import { AppModule } from '../../../app.module.js';
import { ExecutorTransacionalPostgres } from '../../../infrastructure/executor-transacional-postgres.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import { Relogio } from '../../../shared/relogio.js';
import { TrabalhoSegundoPlano } from '../../../shared/trabalho-segundo-plano.js';
import { EnviadorEmail, HashSenha } from '../application/portas.js';
import { VERSOES_ATUAIS } from '../domain/consentimento.js';
import { SenhaAlteradaError } from '../domain/erros.js';
import { novaRedefinicao } from '../domain/redefinicao-senha.js';
import { abrirSessao } from '../domain/sessao.js';
import { GeradorTokenRedefinicaoCripto } from './gerador-token-redefinicao-cripto.js';
import { HashSenhaArgon2 } from './hash-senha-argon2.js';
import { RepositorioRedefinicaoSenhaPostgres } from './repositorio-redefinicao-senha-postgres.js';
import { RepositorioSessaoPostgres } from './repositorio-sessao-postgres.js';

const ORIGEM = 'http://127.0.0.1:3200';
const CSRF = { Origin: ORIGEM, 'X-Corteo-Requisicao': 'web' };
const SENHA = 'SenhaFicticia#2026';
const SENHA_NOVA = 'NovaSenhaFicticia#2027';
const HORA_MS = 60 * 60 * 1000;

/** Argon2 de custo mínimo (a regra de custo real é testada à parte) com gancho para forçar corridas. */
class HashSenhaComGancho extends HashSenhaArgon2 {
  aposVerificar: (() => Promise<void>) | undefined;
  constructor() {
    super({ memoriaKiB: 64, iteracoes: 1, paralelismo: 1 });
  }
  override async verificar(senha: string, hash: string): Promise<boolean> {
    const resultado = await super.verificar(senha, hash);
    const gancho = this.aposVerificar;
    this.aposVerificar = undefined;
    await gancho?.();
    return resultado;
  }
}

let contadorIp = 0;
/** IP fictício (faixa 198.18/15, reservada para teste) único por chamada. */
function ipUnico(): string {
  contadorIp += 1;
  return `198.18.${Math.floor(contadorIp / 250) % 250}.${(contadorIp % 250) + 1}`;
}

function emailUnico(): string {
  return `redef.${randomUUID()}@exemplo.invalid`;
}

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.floor(ordenados.length / 2)] ?? 0;
}

const sha256 = (texto: string): string => createHash('sha256').update(texto).digest('hex');

describe('redefinição de senha (PostgreSQL real em contêiner próprio)', () => {
  let ambiente: AmbienteBanco;
  let app: INestApplication;
  let poolApp: pg.Pool;
  /** Só para observar travas em pg_stat_activity (o papel administrativo não enxerga as outras sessões). */
  let poolSuper: pg.Pool;
  let segundoPlano: TrabalhoSegundoPlano;
  const hash = new HashSenhaComGancho();
  const enviador = new EnviadorEmailMemoria();
  const relogio = new RelogioFixo();
  const anterior = { ...process.env };

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    poolApp = new pg.Pool({ connectionString: ambiente.urlApp, max: 4 });
    poolApp.on('error', () => undefined);
    poolSuper = new pg.Pool({ connectionString: ambiente.urlSuper, max: 1 });
    poolSuper.on('error', () => undefined);
    process.env['DATABASE_URL'] = ambiente.urlApp;
    process.env['JWT_SEGREDO'] = 'segredo-jwt-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['WEB_ORIGEM'] = ORIGEM;
    process.env['LIMITE_SEGREDO'] = 'limite-segredo-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['TRUST_PROXY'] = '1';
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Relogio)
      .useValue(relogio)
      .overrideProvider(HashSenha)
      .useValue(hash)
      .overrideProvider(EnviadorEmail)
      .useValue(enviador)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    segundoPlano = app.get(TrabalhoSegundoPlano);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await poolApp?.end();
    await poolSuper?.end();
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

  const cadastrar = (email: string) =>
    http().post('/v1/autenticacao/cadastro').set('X-Forwarded-For', ipUnico()).send({
      nome: 'Pessoa Ficticia',
      email,
      senha: SENHA,
      termosVersao: VERSOES_ATUAIS.termos,
      privacidadeVersao: VERSOES_ATUAIS.privacidade,
    });

  const entrar = (email: string, senha = SENHA, ip = ipUnico()) =>
    http()
      .post('/v1/autenticacao/entrar')
      .set(CSRF)
      .set('X-Forwarded-For', ip)
      .send({ email, senha });

  const pedir = (email: string, ip = ipUnico()) =>
    http().post('/v1/autenticacao/redefinicao-senha').set('X-Forwarded-For', ip).send({ email });

  const confirmar = (token: string, senha = SENHA_NOVA, ip = ipUnico()) =>
    http()
      .post('/v1/autenticacao/redefinicao-senha/confirmar')
      .set('X-Forwarded-For', ip)
      .send({ token, senha });

  const renovar = (cookie: string) =>
    http()
      .post('/v1/autenticacao/renovar')
      .set(CSRF)
      .set('Cookie', `corteo_refresh=${cookie}`)
      .send({});

  const cookieDe = (r: request.Response): string => {
    const lista = r.headers['set-cookie'] as unknown as string[];
    const linha = lista.find((c) => c.startsWith('corteo_refresh='));
    if (!linha) throw new Error('sem cookie');
    return linha.split(';')[0]!.slice('corteo_refresh='.length);
  };

  /** Conta nova (cadastro pela API) e o id dela. */
  async function novaConta(): Promise<{ email: string; contaId: string }> {
    const email = emailUnico();
    const r = await cadastrar(email);
    expect(r.status).toBe(201);
    return { email, contaId: (r.body as { id: string }).id };
  }

  /** O teste faz o papel do usuário: lê o token da mensagem que seria enviada a este e-mail. */
  function tokenDo(email: string, posicao: 'ultima' | 'primeira' = 'ultima'): string {
    const mensagens = enviador.enviados.filter((m) => m.para === email);
    const mensagem = posicao === 'ultima' ? mensagens.at(-1) : mensagens.at(0);
    const token = /#token=([A-Za-z0-9_-]{43})/.exec(mensagem?.corpo ?? '')?.[1];
    if (!token) throw new Error('mensagem sem token');
    return token;
  }

  async function pedirEEsperar(email: string): Promise<string> {
    expect((await pedir(email)).status).toBe(202);
    await segundoPlano.aguardarTodos();
    return tokenDo(email);
  }

  const contar = async (sql: string, parametros: unknown[] = []): Promise<number> => {
    const r = await ambiente.poolAdmin.query<{ n: number }>(sql, parametros);
    return r.rows[0]?.n ?? -1;
  };

  describe('esquema e privilégios', () => {
    it('a nova tabela global passa na verificação de catálogo (lista explícita, sem RLS)', async () => {
      expect(await auditarCatalogo(ambiente.poolAdmin)).toEqual([]);
    });

    it('corteo_app altera senha_hash, mas não email nem nome; não apaga conta nem redefinicao_senha', async () => {
      const { contaId } = await novaConta();
      await expect(
        poolApp.query(`update conta set senha_hash = senha_hash where id = '${contaId}'`),
      ).resolves.toBeDefined();
      const negados = [
        `update conta set email = 'x@exemplo.invalid' where id = '${contaId}'`,
        `update conta set nome = 'x' where id = '${contaId}'`,
        `update conta set criada_em = now() where id = '${contaId}'`,
        'delete from conta',
        `update redefinicao_senha set token_hash = repeat('0', 64)`,
        `update redefinicao_senha set expira_em = now()`,
        `update redefinicao_senha set conta_id = conta_id`,
        'delete from redefinicao_senha',
        'truncate redefinicao_senha',
      ];
      for (const comando of negados) {
        await expect(poolApp.query(comando), comando).rejects.toMatchObject({ code: '42501' });
      }
      await expect(
        poolApp.query(
          'update redefinicao_senha set usado_em = usado_em, invalidada_em = invalidada_em',
        ),
      ).resolves.toBeDefined();
    });

    it('PUBLIC não tem acesso à tabela de redefinição', async () => {
      const r = await ambiente.poolAdmin.query(
        `select 1 from information_schema.role_table_grants
          where grantee = 'PUBLIC' and table_schema = 'public' and table_name = 'redefinicao_senha'`,
      );
      expect(r.rows).toEqual([]);
    });

    it('restrições: hash SHA-256 em hexadecimal, expira depois de criar e UM token ativo por conta', async () => {
      const { contaId } = await novaConta();
      const agora = new Date();
      const depois = new Date(agora.getTime() + HORA_MS);
      const inserir = (tokenHash: string, expira = depois, usado: Date | null = null) =>
        ambiente.poolAdmin.query(
          `insert into redefinicao_senha (conta_id, token_hash, criada_em, expira_em, usado_em)
           values ($1, $2, $3, $4, $5)`,
          [contaId, tokenHash, agora, expira, usado],
        );
      await expect(inserir('nao-e-hex')).rejects.toMatchObject({ code: '23514' });
      await expect(inserir('a'.repeat(64), agora)).rejects.toMatchObject({ code: '23514' });
      await inserir('a'.repeat(64));
      await expect(inserir('b'.repeat(64))).rejects.toMatchObject({
        code: '23505',
        constraint: 'redefinicao_senha_conta_ativa_unique',
      });
      await expect(inserir('a'.repeat(64), depois, agora)).rejects.toMatchObject({
        code: '23505',
        constraint: 'redefinicao_senha_token_hash_unique',
      });
      await expect(inserir('c'.repeat(64), depois, agora)).resolves.toBeDefined();
    });
  });

  describe('fluxo completo (R2, R3, R6)', () => {
    it('pedido grava só o hash, troca a senha e encerra todas as sessões no banco', async () => {
      const { email, contaId } = await novaConta();
      const login1 = await entrar(email);
      const login2 = await entrar(email);
      expect([login1.status, login2.status]).toEqual([200, 200]);
      const token = await pedirEEsperar(email);

      const guardado = await ambiente.poolAdmin.query(
        'select token_hash, criada_em, expira_em, usado_em, invalidada_em from redefinicao_senha where conta_id = $1',
        [contaId],
      );
      expect(guardado.rows).toHaveLength(1);
      expect(guardado.rows[0]).toMatchObject({
        token_hash: sha256(token),
        criada_em: relogio.agora(),
        expira_em: new Date(relogio.agora().getTime() + HORA_MS),
        usado_em: null,
        invalidada_em: null,
      });
      expect(
        await contar(
          `select count(*)::int as n from redefinicao_senha where redefinicao_senha::text like '%' || $1 || '%'`,
          [token],
        ),
      ).toBe(0);

      const r = await confirmar(token);

      expect(r.status).toBe(204);
      const conta = await ambiente.poolAdmin.query<{ senha_hash: string }>(
        'select senha_hash from conta where id = $1',
        [contaId],
      );
      expect(conta.rows[0]?.senha_hash).toMatch(/^\$argon2id\$v=19\$/);
      expect(
        await contar(
          'select count(*)::int as n from sessao where conta_id = $1 and encerrada_em is null',
          [contaId],
        ),
      ).toBe(0);
      expect(
        await contar(
          'select count(*)::int as n from redefinicao_senha where conta_id = $1 and usado_em = $2',
          [contaId, relogio.agora()],
        ),
      ).toBe(1);
      expect((await renovar(cookieDe(login1))).status).toBe(401);
      expect((await renovar(cookieDe(login2))).status).toBe(401);
      expect((await entrar(email, SENHA)).status).toBe(401);
      expect((await entrar(email, SENHA_NOVA)).status).toBe(200);
    });

    it('uso único: reapresentar o token dá 400 e a senha nova não muda', async () => {
      const { email, contaId } = await novaConta();
      const token = await pedirEEsperar(email);
      expect((await confirmar(token)).status).toBe(204);
      const antes = await ambiente.poolAdmin.query('select senha_hash from conta where id = $1', [
        contaId,
      ]);

      const reuso = await confirmar(token, 'OutraSenha#2028');

      expect(reuso.status).toBe(400);
      const depois = await ambiente.poolAdmin.query('select senha_hash from conta where id = $1', [
        contaId,
      ]);
      expect(depois.rows).toEqual(antes.rows);
      expect((await entrar(email, SENHA_NOVA)).status).toBe(200);
    });

    it('senha fora da política: 400 por campo e o token não é consumido', async () => {
      const { email, contaId } = await novaConta();
      const token = await pedirEEsperar(email);

      const r = await confirmar(token, 'fraca');

      expect(r.status).toBe(400);
      expect((r.body as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe('senha');
      expect(
        await contar(
          'select count(*)::int as n from redefinicao_senha where conta_id = $1 and usado_em is null',
          [contaId],
        ),
      ).toBe(1);
      expect((await confirmar(token)).status).toBe(204);
    });

    it('a captura (e-mail) acontece depois da resposta e a mensagem traz o link com o token no fragmento', async () => {
      const { email } = await novaConta();
      const token = await pedirEEsperar(email);
      const mensagem = enviador.enviados.filter((m) => m.para === email).at(-1);
      expect(mensagem?.corpo).toContain(`${ORIGEM}/redefinir-senha#token=${token}`);
      expect(mensagem?.corpo).not.toContain('?token=');
    });
  });

  describe('expiração, novo pedido e concorrência (R2, R3, R4)', () => {
    it('expira em 1 hora: 1 ms antes ainda vale; no instante do vencimento é 400', async () => {
      const { email: a } = await novaConta();
      const { email: b } = await novaConta();
      const base = relogio.agora();
      const tokenA = await pedirEEsperar(a);
      const tokenB = await pedirEEsperar(b);

      relogio.definir(new Date(base.getTime() + HORA_MS - 1));
      expect((await confirmar(tokenA)).status).toBe(204);
      relogio.definir(new Date(base.getTime() + HORA_MS));
      const vencido = await confirmar(tokenB);
      relogio.definir(base);

      expect(vencido.status).toBe(400);
      expect((vencido.body as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe('token');
    });

    it('novo pedido invalida o anterior: o primeiro token dá 400 e há UM token ativo no banco', async () => {
      const { email, contaId } = await novaConta();
      const primeiro = await pedirEEsperar(email);
      const segundo = await pedirEEsperar(email);

      expect(primeiro).not.toBe(segundo);
      expect(
        await contar(
          'select count(*)::int as n from redefinicao_senha where conta_id = $1 and usado_em is null and invalidada_em is null',
          [contaId],
        ),
      ).toBe(1);
      expect((await confirmar(primeiro)).status).toBe(400);
      expect((await confirmar(segundo)).status).toBe(204);
    });

    it('seis usos simultâneos do mesmo token: um 204 e cinco 400, nenhum 5xx', async () => {
      const { email, contaId } = await novaConta();
      const token = await pedirEEsperar(email);

      const respostas = await Promise.all(
        Array.from({ length: 6 }, (_, i) => confirmar(token, `SenhaSimultanea#${i}${i}${i}`)),
      );
      const status = respostas.map((r) => r.status);

      expect(status.filter((s) => s === 204)).toHaveLength(1);
      expect(status.filter((s) => s === 400)).toHaveLength(5);
      expect(
        await contar(
          'select count(*)::int as n from redefinicao_senha where conta_id = $1 and usado_em is not null',
          [contaId],
        ),
      ).toBe(1);
    });

    it('três pedidos simultâneos: sem deadlock, 3 e-mails e exatamente um token que funciona', async () => {
      const { email, contaId } = await novaConta();
      const respostas = await Promise.all(Array.from({ length: 3 }, () => pedir(email)));
      expect(respostas.map((r) => r.status)).toEqual([202, 202, 202]);
      await segundoPlano.aguardarTodos();

      const tokens = enviador.enviados
        .filter((m) => m.para === email)
        .map((m) => /#token=([A-Za-z0-9_-]{43})/.exec(m.corpo)?.[1] ?? '');
      expect(tokens).toHaveLength(3);
      expect(
        await contar(
          'select count(*)::int as n from redefinicao_senha where conta_id = $1 and usado_em is null and invalidada_em is null',
          [contaId],
        ),
      ).toBe(1);
      const resultados: number[] = [];
      for (const t of tokens) resultados.push((await confirmar(t)).status);
      expect(resultados.filter((s) => s === 204)).toHaveLength(1);
      expect(resultados.filter((s) => s === 400)).toHaveLength(2);
    });

    it('pedido e uso do token simultâneos: nunca dois tokens válidos, nunca 5xx (20 rodadas)', async () => {
      for (let i = 0; i < 20; i += 1) {
        const { email, contaId } = await novaConta();
        const antigo = await pedirEEsperar(email);

        const [uso, novo] = await Promise.all([confirmar(antigo), pedir(email)]);
        await segundoPlano.aguardarTodos();

        expect([204, 400]).toContain(uso.status);
        expect(novo.status).toBe(202);
        expect(
          await contar(
            'select count(*)::int as n from redefinicao_senha where conta_id = $1 and usado_em is null and invalidada_em is null',
            [contaId],
          ),
        ).toBe(1);
        const atual = tokenDo(email);
        expect((await confirmar(atual)).status).toBe(204);
      }
    });

    it('login × redefinição (determinístico): senha trocada ENTRE a verificação e a sessão → 401 e nenhuma sessão', async () => {
      const { email, contaId } = await novaConta();
      const token = await pedirEEsperar(email);
      let statusDaTroca = 0;
      hash.aposVerificar = async () => {
        statusDaTroca = (await confirmar(token)).status;
      };

      const login = await entrar(email, SENHA);

      expect(statusDaTroca).toBe(204);
      expect(login.status).toBe(401);
      expect(login.headers['set-cookie']).toBeUndefined();
      expect(
        await contar('select count(*)::int as n from sessao where conta_id = $1', [contaId]),
      ).toBe(0);
      expect((await entrar(email, SENHA_NOVA)).status).toBe(200);
    });

    it('login × redefinição na trava: abrir() espera a troca em andamento, relê o hash e recusa', async () => {
      const { email, contaId } = await novaConta();
      const antigo = await ambiente.poolAdmin.query<{ senha_hash: string }>(
        'select senha_hash from conta where id = $1',
        [contaId],
      );
      const senhaHashAntigo = antigo.rows[0]?.senha_hash ?? '';
      const repositorio = new RepositorioSessaoPostgres(new ExecutorTransacionalPostgres(poolApp));
      const admin = await ambiente.poolAdmin.connect();
      try {
        await admin.query('begin');
        await admin.query(`update conta set senha_hash = '$argon2id$novo' where id = $1`, [
          contaId,
        ]);

        const nova = abrirSessao(contaId, 'Chrome em Windows', relogio.agora());
        const abertura = repositorio
          .abrir(nova, sha256('refresh-ficticio'), relogio.agora(), senhaHashAntigo)
          .then(
            () => 'abriu',
            (erro: unknown) => erro,
          );
        await esperarBloqueio();
        await admin.query('commit');

        expect(await abertura).toBeInstanceOf(SenhaAlteradaError);
      } finally {
        admin.release();
      }
      expect(
        await contar('select count(*)::int as n from sessao where conta_id = $1', [contaId]),
      ).toBe(0);
      expect((await entrar(email, SENHA)).status).toBe(401);
    });

    it('redefinição na trava: login que já segurava a conta termina antes e a sessão criada é encerrada', async () => {
      const { email, contaId } = await novaConta();
      const gerador = new GeradorTokenRedefinicaoCripto();
      const repositorio = new RepositorioRedefinicaoSenhaPostgres(
        new ExecutorTransacionalPostgres(poolApp),
      );
      const token = gerador.gerar();
      await repositorio.emitir(
        novaRedefinicao(contaId, token.hash, relogio.agora()),
        relogio.agora(),
      );
      const admin = await ambiente.poolAdmin.connect();
      try {
        await admin.query('begin');
        // Simula o login no meio de `abrir`: segura a conta em modo compartilhado.
        await admin.query('select id from conta where id = $1 for share', [contaId]);

        const troca = repositorio.redefinir(token.hash, '$argon2id$trocada', relogio.agora());
        await esperarBloqueio();
        await admin.query(
          `insert into sessao (conta_id, agente, criada_em, expira_em)
           values ($1, 'Chrome em Windows', $2, $3)`,
          [contaId, relogio.agora(), new Date(relogio.agora().getTime() + HORA_MS)],
        );
        await admin.query('commit');

        expect(await troca).toMatchObject({ tipo: 'redefinida', contaId, email });
      } finally {
        admin.release();
      }
      expect(
        await contar(
          'select count(*)::int as n from sessao where conta_id = $1 and encerrada_em is null',
          [contaId],
        ),
      ).toBe(0);
    });

    /** Espera uma consulta do papel da aplicação ficar bloqueada por trava (e não falhar por tempo). */
    async function esperarBloqueio(): Promise<void> {
      for (let i = 0; i < 100; i += 1) {
        const r = await poolSuper.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity
            where usename = 'corteo_app' and wait_event_type = 'Lock'`,
        );
        if ((r.rows[0]?.n ?? 0) > 0) return;
        await new Promise((resolver) => setTimeout(resolver, 50));
      }
      throw new Error('a operação não ficou aguardando a trava');
    }
  });

  describe('neutralidade e tempo (R1)', () => {
    it('conta existente e inexistente: mesmo status, mesmo corpo e mesmos cabeçalhos', async () => {
      const { email } = await novaConta();
      const existente = await pedir(email);
      const inexistente = await pedir(emailUnico());
      await segundoPlano.aguardarTodos();

      expect([existente.status, inexistente.status]).toEqual([202, 202]);
      expect(inexistente.body).toEqual(existente.body);
      for (const cabecalho of ['content-type', 'cache-control', 'referrer-policy']) {
        expect(inexistente.headers[cabecalho], cabecalho).toBe(existente.headers[cabecalho]);
      }
      expect(enviador.enviados.some((m) => m.para === email)).toBe(true);
    });

    it('com adaptador LENTO (250 ms), a razão entre as medianas existente/inexistente fica em até 1,5', async () => {
      const rodadas = 24;
      const emailsExistentes: string[] = [];
      for (let i = 0; i < rodadas + 4; i += 1) emailsExistentes.push((await novaConta()).email);
      enviador.atrasoMs = 250;
      try {
        // Aquecimento (conexões, JIT) fora da medição.
        for (let i = 0; i < 4; i += 1) {
          await pedir(emailsExistentes[rodadas + i] ?? '');
          await pedir(emailUnico());
        }
        const comConta: number[] = [];
        const semConta: number[] = [];
        for (let i = 0; i < rodadas; i += 1) {
          // Intercalado: qualquer deriva da máquina afeta os dois grupos igualmente.
          let inicio = performance.now();
          const a = await pedir(emailsExistentes[i] ?? '');
          comConta.push(performance.now() - inicio);
          inicio = performance.now();
          const b = await pedir(emailUnico());
          semConta.push(performance.now() - inicio);
          expect([a.status, b.status]).toEqual([202, 202]);
        }
        const [mA, mB] = [mediana(comConta), mediana(semConta)];
        const razao = Math.max(mA, mB) / Math.min(mA, mB);
        expect(mA).toBeLessThan(150); // a resposta NÃO espera o envio lento
        expect(razao, `medianas ${mA.toFixed(1)} ms x ${mB.toFixed(1)} ms`).toBeLessThanOrEqual(
          1.5,
        );
        await segundoPlano.aguardarTodos();
        expect(enviador.enviados.filter((m) => emailsExistentes.includes(m.para))).toHaveLength(
          rodadas + 4,
        );
      } finally {
        enviador.atrasoMs = 0;
      }
    }, 120_000);

    it('falha do provedor: a mesma resposta e o pedido fica registrado (novo pedido é possível)', async () => {
      const { email, contaId } = await novaConta();
      enviador.falhar = new Error('falha-ficticia');
      try {
        const r = await pedir(email);
        await segundoPlano.aguardarTodos();
        expect(r.status).toBe(202);
      } finally {
        enviador.falhar = undefined;
      }
      expect(
        await contar('select count(*)::int as n from redefinicao_senha where conta_id = $1', [
          contaId,
        ]),
      ).toBe(1);
      const token = await pedirEEsperar(email);
      expect((await confirmar(token)).status).toBe(204);
    });
  });

  describe('limites (R5)', () => {
    it('4º pedido da mesma conta: 429 com Retry-After de 1 h, igual para conta inexistente; sem e-mail no banco', async () => {
      const { email } = await novaConta();
      const fantasma = emailUnico();
      const bloquear = async (alvo: string): Promise<request.Response> => {
        for (let i = 0; i < 3; i += 1) expect((await pedir(alvo)).status).toBe(202);
        return pedir(alvo);
      };
      const a = await bloquear(email);
      const b = await bloquear(fantasma);

      expect([a.status, b.status]).toEqual([429, 429]);
      expect(a.headers['retry-after']).toBe('3600');
      expect(b.headers['retry-after']).toBe('3600');
      expect((b.body as { detail: string }).detail).toBe((a.body as { detail: string }).detail);
      const chaves = await ambiente.poolAdmin.query<{ chave: string; escopo: string }>(
        `select chave, escopo from limite_tentativa where escopo like 'redefinicao%'`,
      );
      expect(chaves.rows.length).toBeGreaterThan(0);
      for (const { chave } of chaves.rows) expect(chave).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(chaves.rows)).not.toContain('exemplo.invalid');
    });

    it('doze pedidos simultâneos da mesma conta: exatamente 3 passam e 9 recebem 429', async () => {
      const { email } = await novaConta();
      const respostas = await Promise.all(Array.from({ length: 12 }, () => pedir(email)));
      await segundoPlano.aguardarTodos();
      const status = respostas.map((r) => r.status);
      expect(status.filter((s) => s === 202)).toHaveLength(3);
      expect(status.filter((s) => s === 429)).toHaveLength(9);
    });

    it('a mesma origem tem teto de 10 pedidos por hora; outra origem não é afetada', async () => {
      const ip = ipUnico();
      for (let i = 0; i < 10; i += 1) expect((await pedir(emailUnico(), ip)).status).toBe(202);
      const r = await pedir(emailUnico(), ip);
      expect(r.status).toBe(429);
      expect(r.headers['retry-after']).toBe('3600');
      expect((await pedir(emailUnico(), ipUnico())).status).toBe(202);
    });

    it('o limite volta depois da janela de 1 hora', async () => {
      const { email } = await novaConta();
      for (let i = 0; i < 3; i += 1) await pedir(email);
      expect((await pedir(email)).status).toBe(429);
      const base = relogio.agora();
      relogio.definir(new Date(base.getTime() + HORA_MS));
      try {
        expect((await pedir(email)).status).toBe(202);
      } finally {
        relogio.definir(base);
      }
    });

    it('redefinir zera o bloqueio de login do par e-mail + origem usado na confirmação', async () => {
      const { email } = await novaConta();
      const ip = ipUnico();
      for (let i = 0; i < 5; i += 1)
        expect((await entrar(email, 'Errada#9999', ip)).status).toBe(401);
      expect((await entrar(email, SENHA_NOVA, ip)).status).toBe(429);
      const token = await pedirEEsperar(email);

      expect((await confirmar(token, SENHA_NOVA, ip)).status).toBe(204);

      expect((await entrar(email, SENHA_NOVA, ip)).status).toBe(200);
    });

    it('confirmar com token inválido NÃO zera o bloqueio de login', async () => {
      const { email } = await novaConta();
      const ip = ipUnico();
      for (let i = 0; i < 5; i += 1) await entrar(email, 'Errada#9999', ip);

      expect((await confirmar('A'.repeat(43), SENHA_NOVA, ip)).status).toBe(400);

      expect((await entrar(email, SENHA, ip)).status).toBe(429);
    });
  });
});
