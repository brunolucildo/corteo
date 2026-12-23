import { describe, expect, it, vi } from 'vitest';
import { GeradorTokenRedefinicaoFalso } from '../../../../test/identidade-dubles.js';
import { LimiteMemoria } from '../../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioRedefinicaoSenhaMemoria,
  RepositorioSessaoMemoria,
} from '../../../../test/repositorios-memoria.js';
import { DadosRedefinicaoInvalidosError, TokenRedefinicaoInvalidoError } from './erros.js';
import { partesLimiteLogin, REGRA_LIMITE_LOGIN } from '../domain/limites.js';
import { novaRedefinicao, DURACAO_REDEFINICAO_MS } from '../domain/redefinicao-senha.js';
import { abrirSessao } from '../domain/sessao.js';
import { HashSenha } from './portas.js';
import { RedefinirSenha } from './redefinir-senha.js';

const EMAIL = 'maria@exemplo.invalid';
const IP = '203.0.113.7';
const SENHA_NOVA = 'NovaSenha#2026';

class HashSenhaDuble extends HashSenha {
  readonly gerarMock = vi.fn((senha: string): Promise<string> => Promise.resolve(`$fake$${senha}`));
  gerar(senha: string): Promise<string> {
    return this.gerarMock(senha);
  }
  verificar(): Promise<boolean> {
    return Promise.resolve(false);
  }
  hashFicticio(): Promise<string> {
    return Promise.resolve('$fake$ficticio');
  }
}

async function cenario() {
  const contas = new RepositorioContaMemoria();
  const sessoes = new RepositorioSessaoMemoria(contas);
  const redefinicoes = new RepositorioRedefinicaoSenhaMemoria(contas, sessoes);
  const relogio = new RelogioFixo();
  const limite = new LimiteMemoria();
  const tokens = new GeradorTokenRedefinicaoFalso();
  const hash = new HashSenhaDuble();
  const { id: contaId } = await contas.criarComConsentimentos(
    { nome: 'Maria', email: EMAIL, senhaHash: '$fake$antiga', criadaEm: relogio.agora() },
    [],
  );
  const emitir = async () => {
    const t = tokens.gerar();
    await redefinicoes.emitir(novaRedefinicao(contaId, t.hash, relogio.agora()), relogio.agora());
    return t.token;
  };
  const caso = new RedefinirSenha(redefinicoes, tokens, hash, relogio, limite);
  const confirmar = (token: string | undefined, novaSenha: string | undefined = SENHA_NOVA) =>
    caso.executar({ token, novaSenha, origem: IP });
  return { caso, confirmar, emitir, contas, sessoes, redefinicoes, relogio, limite, hash, contaId };
}

describe('RedefinirSenha (R2, R3, R4)', () => {
  it('troca a senha, encerra TODAS as sessões ativas e consome o token', async () => {
    const { confirmar, emitir, contas, sessoes, relogio, contaId } = await cenario();
    const a = await sessoes.abrir(
      abrirSessao(contaId, 'A', relogio.agora()),
      'h1',
      relogio.agora(),
      '$fake$antiga',
    );
    const b = await sessoes.abrir(
      abrirSessao(contaId, 'B', relogio.agora()),
      'h2',
      relogio.agora(),
      '$fake$antiga',
    );
    const token = await emitir();

    await confirmar(token);

    expect(contas.contas.get(contaId)?.senhaHash).toBe(`$fake$${SENHA_NOVA}`);
    expect(sessoes.sessoes.get(a.id)?.encerradaEm).not.toBeNull();
    expect(sessoes.sessoes.get(b.id)?.encerradaEm).not.toBeNull();
  });

  it('uso único: o mesmo token na segunda vez é recusado', async () => {
    const { confirmar, emitir } = await cenario();
    const token = await emitir();
    await confirmar(token);
    await expect(confirmar(token)).rejects.toBeInstanceOf(TokenRedefinicaoInvalidoError);
  });

  it('token expirado (1 h) é recusado; um milissegundo antes ainda vale', async () => {
    const { confirmar, emitir, relogio } = await cenario();
    const vivo = await emitir();
    relogio.avancarMs(DURACAO_REDEFINICAO_MS - 1);
    await expect(confirmar(vivo)).resolves.toBeUndefined();

    const velho = await emitir();
    relogio.avancarMs(DURACAO_REDEFINICAO_MS);
    await expect(confirmar(velho)).rejects.toBeInstanceOf(TokenRedefinicaoInvalidoError);
  });

  it('novo pedido invalida o anterior: o primeiro token é recusado e o segundo vale (R4)', async () => {
    const { confirmar, emitir } = await cenario();
    const primeiro = await emitir();
    const segundo = await emitir();
    await expect(confirmar(primeiro)).rejects.toBeInstanceOf(TokenRedefinicaoInvalidoError);
    await expect(confirmar(segundo)).resolves.toBeUndefined();
  });

  it('token ausente, malformado ou desconhecido: o mesmo erro, sem custo de Argon2', async () => {
    const { confirmar, hash } = await cenario();
    for (const token of [undefined, '', 'curto', 'x'.repeat(200), `t${'9'.repeat(42)}`]) {
      await expect(confirmar(token), String(token)).rejects.toBeInstanceOf(
        TokenRedefinicaoInvalidoError,
      );
    }
    expect(hash.gerarMock).not.toHaveBeenCalled();
  });

  it('senha fora da política: erro no campo senha, o token NÃO é consumido e Argon2 não roda', async () => {
    const { caso, confirmar, emitir, hash } = await cenario();
    const token = await emitir();
    for (const fraca of ['curta1!', 'semnumero#A', 'x'.repeat(129)]) {
      const erro = await confirmar(token, fraca).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(DadosRedefinicaoInvalidosError);
      expect((erro as DadosRedefinicaoInvalidosError).erros[0]?.campo).toBe('senha');
    }
    await expect(caso.executar({ token, novaSenha: undefined, origem: IP })).rejects.toBeInstanceOf(
      DadosRedefinicaoInvalidosError,
    );
    expect(hash.gerarMock).not.toHaveBeenCalled();
    await expect(confirmar(token)).resolves.toBeUndefined();
  });

  it('zera o limite de login do par e-mail + origem (e só dele)', async () => {
    const { confirmar, emitir, limite, relogio } = await cenario();
    const agora = relogio.agora();
    for (let i = 0; i < 5; i += 1) {
      await limite.reservar(REGRA_LIMITE_LOGIN, partesLimiteLogin(EMAIL, EMAIL, IP), agora);
      await limite.reservar(
        REGRA_LIMITE_LOGIN,
        partesLimiteLogin(EMAIL, EMAIL, '198.51.100.1'),
        agora,
      );
    }
    expect((await limite.consultar(REGRA_LIMITE_LOGIN, [EMAIL, IP], agora)).permitido).toBe(false);

    await confirmar(await emitir());

    expect((await limite.consultar(REGRA_LIMITE_LOGIN, [EMAIL, IP], agora)).permitido).toBe(true);
    expect(
      (await limite.consultar(REGRA_LIMITE_LOGIN, [EMAIL, '198.51.100.1'], agora)).permitido,
    ).toBe(false);
  });

  it('falha ao zerar o limite não desfaz nem esconde a troca concluída', async () => {
    const { confirmar, emitir, limite, contas, contaId } = await cenario();
    vi.spyOn(limite, 'zerar').mockRejectedValue(new Error('falha-ficticia'));
    await expect(confirmar(await emitir())).resolves.toBeUndefined();
    expect(contas.contas.get(contaId)?.senhaHash).toBe(`$fake$${SENHA_NOVA}`);
  });
});
