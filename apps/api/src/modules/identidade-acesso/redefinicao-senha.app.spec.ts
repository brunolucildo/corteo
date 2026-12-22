import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnviadorEmailMemoria } from '../../../test/identidade-dubles.js';
import { LimiteMemoria } from '../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioRedefinicaoSenhaMemoria,
  RepositorioSessaoMemoria,
} from '../../../test/repositorios-memoria.js';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { LimiteRequisicoes } from '../../shared/limite-requisicoes.js';
import { Relogio } from '../../shared/relogio.js';
import { TrabalhoSegundoPlano } from '../../shared/trabalho-segundo-plano.js';
import { EnviadorEmail, HashSenha } from './application/portas.js';
import { VERSOES_ATUAIS } from './domain/consentimento.js';
import {
  RepositorioConta,
  RepositorioRedefinicaoSenha,
  RepositorioSessao,
} from './domain/repositorios.js';
import { HashSenhaArgon2 } from './infrastructure/hash-senha-argon2.js';

const ORIGEM = 'http://127.0.0.1:3200';
const CSRF = { Origin: ORIGEM, 'X-Corteo-Requisicao': 'web' };
// Valores FICTÍCIOS e sentinelas de vazamento.
const SENHA = 'SenhaAntiga#4242';
const SENHA_NOVA = 'SenhaNovaSentinela#7777';
const EMAIL = 'sentinela.redefinicao@exemplo.invalid';
const MENSAGEM_FIXA = 'Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.';

function cookieDe(r: request.Response): string {
  const lista = r.headers['set-cookie'] as unknown as string[] | undefined;
  const linha = lista?.find((c) => c.startsWith('corteo_refresh='));
  if (!linha) throw new Error('sem cookie de refresh');
  return linha.split(';')[0]!.slice('corteo_refresh='.length);
}

describe('redefinição de senha (app, sem Docker)', () => {
  let app: INestApplication;
  let contas: RepositorioContaMemoria;
  let sessoes: RepositorioSessaoMemoria;
  let limite: LimiteMemoria;
  let segundoPlano: TrabalhoSegundoPlano;
  const enviador = new EnviadorEmailMemoria();
  const relogio = new RelogioFixo();
  const saida: string[] = [];
  const ambienteAnterior = { ...process.env };
  let contadorIp = 0;
  const ipUnico = (): string => {
    contadorIp += 1;
    return `198.18.${Math.floor(contadorIp / 250)}.${(contadorIp % 250) + 1}`;
  };

  beforeAll(async () => {
    process.env['JWT_SEGREDO'] = 'segredo-jwt-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['WEB_ORIGEM'] = ORIGEM;
    process.env['TRUST_PROXY'] = '1';
    contas = new RepositorioContaMemoria();
    sessoes = new RepositorioSessaoMemoria(contas);
    const redefinicoes = new RepositorioRedefinicaoSenhaMemoria(contas, sessoes);
    limite = new LimiteMemoria();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(RepositorioConta)
      .useValue(contas)
      .overrideProvider(RepositorioSessao)
      .useValue(sessoes)
      .overrideProvider(RepositorioRedefinicaoSenha)
      .useValue(redefinicoes)
      .overrideProvider(Relogio)
      .useValue(relogio)
      .overrideProvider(LimiteRequisicoes)
      .useValue(limite)
      .overrideProvider(EnviadorEmail)
      .useValue(enviador)
      .overrideProvider(HashSenha)
      .useValue(new HashSenhaArgon2({ memoriaKiB: 64, iteracoes: 1, paralelismo: 1 }))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    segundoPlano = app.get(TrabalhoSegundoPlano);
  });

  beforeEach(() => {
    relogio.definir(new Date('2026-12-22T12:00:00.000Z'));
    contas.contas.clear();
    contas.consentimentos.length = 0;
    sessoes.sessoes.clear();
    sessoes.refreshes.clear();
    limite.estados.clear();
    enviador.enviados.length = 0;
    enviador.atrasoMs = 0;
    enviador.falhar = undefined;
  });

  afterEach(() => {
    saida.length = 0;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    for (const chave of ['JWT_SEGREDO', 'WEB_ORIGEM', 'TRUST_PROXY']) {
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

  const cadastrar = () =>
    http().post('/v1/autenticacao/cadastro').set('X-Forwarded-For', ipUnico()).send({
      nome: 'Maria Ficticia',
      email: EMAIL,
      senha: SENHA,
      termosVersao: VERSOES_ATUAIS.termos,
      privacidadeVersao: VERSOES_ATUAIS.privacidade,
    });

  const logar = (senha: string) =>
    http()
      .post('/v1/autenticacao/entrar')
      .set(CSRF)
      .set('X-Forwarded-For', ipUnico())
      .send({ email: EMAIL, senha });

  const pedir = (email: unknown = EMAIL, ip = ipUnico()) =>
    http().post('/v1/autenticacao/redefinicao-senha').set('X-Forwarded-For', ip).send({ email });

  const confirmar = (token: unknown, senha: unknown = SENHA_NOVA) =>
    http()
      .post('/v1/autenticacao/redefinicao-senha/confirmar')
      .set('X-Forwarded-For', ipUnico())
      .send({ token, senha });

  /** Pede o link e devolve o token lido da mensagem capturada (o teste faz o papel do usuário). */
  async function pedirETokenDoEmail(): Promise<string> {
    expect((await pedir()).status).toBe(202);
    await segundoPlano.aguardarTodos();
    const mensagem = enviador.enviados.at(-1);
    const token = /#token=([A-Za-z0-9_-]{43})/.exec(mensagem?.corpo ?? '')?.[1];
    if (!token) throw new Error('mensagem sem token');
    return token;
  }

  describe('solicitação (R1, R6)', () => {
    it('202 com a MESMA resposta para conta existente e inexistente, sem cache e sem referrer', async () => {
      await cadastrar();
      const existente = await pedir(EMAIL);
      const inexistente = await pedir('ninguem@exemplo.invalid');

      expect(existente.status).toBe(202);
      expect(inexistente.status).toBe(202);
      expect(existente.body).toEqual({ mensagem: MENSAGEM_FIXA });
      expect(inexistente.body).toEqual(existente.body);
      for (const r of [existente, inexistente]) {
        expect(r.headers['cache-control']).toBe('no-store');
        expect(r.headers['referrer-policy']).toBe('no-referrer');
      }
      await segundoPlano.aguardarTodos();
      expect(enviador.enviados).toHaveLength(1);
      expect(enviador.enviados[0]?.para).toBe(EMAIL);
    });

    it('não exige autenticação (rota pública) e nunca devolve token nem hash', async () => {
      await cadastrar();
      const r = await pedir();
      expect(r.status).toBe(202);
      await segundoPlano.aguardarTodos();
      const token = /#token=([A-Za-z0-9_-]{43})/.exec(enviador.enviados[0]?.corpo ?? '')?.[1] ?? '';
      expect(token).not.toBe('');
      expect(r.text).not.toContain(token);
    });

    it('e-mail ausente ou malformado: 400 problem+json com erro no campo email', async () => {
      for (const email of [null, '', 'isto-nao-e-email', 42]) {
        const r = await pedir(email);
        expect(r.status, String(email)).toBe(400);
        expect(r.headers['content-type']).toContain('application/problem+json');
        expect((r.body as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe('email');
      }
    });

    it('4º pedido da mesma conta: 429 com Retry-After, igual para e-mail inexistente', async () => {
      await cadastrar();
      const bloquear = async (email: string) => {
        for (let i = 0; i < 3; i += 1) expect((await pedir(email)).status).toBe(202);
        return pedir(email);
      };
      const a = await bloquear(EMAIL);
      const b = await bloquear('ninguem@exemplo.invalid');

      expect([a.status, b.status]).toEqual([429, 429]);
      expect(a.headers['retry-after']).toBe('3600');
      expect(b.headers['retry-after']).toBe(a.headers['retry-after']);
      expect(a.headers['content-type']).toContain('application/problem+json');
      expect((b.body as { detail: string }).detail).toBe((a.body as { detail: string }).detail);
    });

    it('o 11º pedido da mesma origem é 429 (10 por hora), mesmo com e-mails diferentes', async () => {
      const ip = ipUnico();
      for (let i = 0; i < 10; i += 1) {
        expect((await pedir(`pessoa${i}@exemplo.invalid`, ip)).status).toBe(202);
      }
      const r = await pedir('outra@exemplo.invalid', ip);
      expect(r.status).toBe(429);
      expect(r.headers['retry-after']).toBe('3600');
    });
  });

  describe('confirmação (R2, R3, R4)', () => {
    it('fluxo completo: senha trocada, nova senha entra, antiga não, sessão antiga recusada', async () => {
      await cadastrar();
      const login = await logar(SENHA);
      expect(login.status).toBe(200);
      const refreshAntigo = cookieDe(login);
      const token = await pedirETokenDoEmail();

      const r = await confirmar(token);

      expect(r.status).toBe(204);
      expect(r.text).toBe('');
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.headers['referrer-policy']).toBe('no-referrer');
      expect((await logar(SENHA_NOVA)).status).toBe(200);
      expect((await logar(SENHA)).status).toBe(401);
      const renovacao = await http()
        .post('/v1/autenticacao/renovar')
        .set(CSRF)
        .set('Cookie', `corteo_refresh=${refreshAntigo}`)
        .send({});
      expect(renovacao.status).toBe(401);
      const acessoAntigo = await http()
        .get('/v1/autenticacao/conta')
        .set('Authorization', `Bearer ${(login.body as { tokenAcesso: string }).tokenAcesso}`);
      expect(acessoAntigo.status).toBe(401);
    });

    it('uso único: o mesmo link na segunda vez dá 400 com erro no campo token', async () => {
      await cadastrar();
      const token = await pedirETokenDoEmail();
      expect((await confirmar(token)).status).toBe(204);

      const reuso = await confirmar(token);

      expect(reuso.status).toBe(400);
      expect(reuso.headers['content-type']).toContain('application/problem+json');
      expect((reuso.body as { erros: unknown }).erros).toEqual([
        { campo: 'token', mensagem: 'Link inválido ou expirado. Peça um novo link.' },
      ]);
    });

    it('token expirado (depois de 1 hora): o mesmo 400', async () => {
      await cadastrar();
      const token = await pedirETokenDoEmail();
      relogio.avancarMs(60 * 60 * 1000);
      const r = await confirmar(token);
      expect(r.status).toBe(400);
      expect((r.body as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe('token');
    });

    it('token desconhecido, malformado ou ausente: respostas idênticas entre si', async () => {
      await cadastrar();
      const respostas = await Promise.all(
        ['A'.repeat(43), 'curto', null, 123].map((t) => confirmar(t)),
      );
      for (const r of respostas) {
        expect(r.status).toBe(400);
        expect((r.body as { erros: unknown }).erros).toEqual([
          { campo: 'token', mensagem: 'Link inválido ou expirado. Peça um novo link.' },
        ]);
      }
    });

    it('primeiro token é recusado depois de um segundo pedido; o segundo vale (R4)', async () => {
      await cadastrar();
      const primeiro = await pedirETokenDoEmail();
      const segundo = await pedirETokenDoEmail();

      expect((await confirmar(primeiro)).status).toBe(400);
      expect((await confirmar(segundo)).status).toBe(204);
    });

    it('senha fora da política: 400 no campo senha e o token continua valendo', async () => {
      await cadastrar();
      const token = await pedirETokenDoEmail();

      const fraca = await confirmar(token, 'fraca');
      expect(fraca.status).toBe(400);
      expect((fraca.body as { erros: Array<{ campo: string }> }).erros[0]?.campo).toBe('senha');
      expect((await confirmar(token, null)).status).toBe(400);

      expect((await confirmar(token)).status).toBe(204);
    });

    it('o login com a senha antiga deixa de valer e o limite de login é zerado pela redefinição', async () => {
      await cadastrar();
      const ip = '203.0.113.50';
      const errar = () =>
        http()
          .post('/v1/autenticacao/entrar')
          .set(CSRF)
          .set('X-Forwarded-For', ip)
          .send({ email: EMAIL, senha: 'Errada#9999' });
      for (let i = 0; i < 5; i += 1) expect((await errar()).status).toBe(401);
      expect((await errar()).status).toBe(429);
      const token = await pedirETokenDoEmail();

      const r = await http()
        .post('/v1/autenticacao/redefinicao-senha/confirmar')
        .set('X-Forwarded-For', ip)
        .send({ token, senha: SENHA_NOVA });
      expect(r.status).toBe(204);

      const entrou = await http()
        .post('/v1/autenticacao/entrar')
        .set(CSRF)
        .set('X-Forwarded-For', ip)
        .send({ email: EMAIL, senha: SENHA_NOVA });
      expect(entrou.status).toBe(200);
    });
  });

  describe('logs e segundo plano (R7)', () => {
    it('falha do provedor: resposta idêntica e log só com evento, tipo do erro e correlationId', async () => {
      await cadastrar();
      capturarLog();
      enviador.falhar = new TypeError(`falha do provedor para ${EMAIL} tokenficticio-abc123xyz`);

      const r = await pedir(EMAIL.toUpperCase());
      await segundoPlano.aguardarTodos();
      const log = saida.join('');
      vi.restoreAllMocks();

      expect(r.status).toBe(202);
      expect(r.body).toEqual({ mensagem: MENSAGEM_FIXA });
      const falha = log
        .split('\n')
        .filter((l) => l.trim() !== '')
        .map((l) => JSON.parse(l) as Record<string, unknown>)
        .find((l) => l['mensagem'] === 'falha_segundo_plano');
      expect(falha).toMatchObject({
        nivel: 'error',
        tarefa: 'redefinicao_senha_enviar',
        tipoErro: 'TypeError',
        correlationId: r.headers['x-correlation-id'],
      });
      for (const proibido of [EMAIL, 'tokenficticio-abc123xyz', 'falha do provedor']) {
        expect(log).not.toContain(proibido);
      }
    });

    it('fluxo completo: nenhum log contém e-mail, token, senha ou corpo da mensagem', async () => {
      await cadastrar();
      capturarLog();
      expect((await pedir(EMAIL)).status).toBe(202);
      await segundoPlano.aguardarTodos();
      const mensagem = enviador.enviados.at(-1);
      const token = /#token=([A-Za-z0-9_-]{43})/.exec(mensagem?.corpo ?? '')?.[1] ?? '';
      expect((await confirmar(token)).status).toBe(204);
      expect((await confirmar(token)).status).toBe(400);
      const log = saida.join('');
      vi.restoreAllMocks();

      expect(token).not.toBe('');
      for (const proibido of [EMAIL, token, SENHA_NOVA, 'Recebemos um pedido', '#token=']) {
        expect(log).not.toContain(proibido);
      }
    });

    it('enviador lento não atrasa a resposta (envio roda depois dela)', async () => {
      await cadastrar();
      enviador.atrasoMs = 300;
      const inicio = performance.now();
      const r = await pedir(EMAIL);
      const duracao = performance.now() - inicio;
      expect(r.status).toBe(202);
      expect(duracao).toBeLessThan(250);
      await segundoPlano.aguardarTodos();
      expect(enviador.enviados).toHaveLength(1);
    });
  });
});
