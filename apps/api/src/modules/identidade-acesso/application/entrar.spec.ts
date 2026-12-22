import { describe, expect, it, vi } from 'vitest';
import { GeradorRefreshFalso, TokenAcessoFalso } from '../../../../test/identidade-dubles.js';
import { LimiteMemoria } from '../../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioSessaoMemoria,
} from '../../../../test/repositorios-memoria.js';
import { LimiteExcedidoError } from '../../../shared/limite-requisicoes.js';
import { CredenciaisInvalidasError, DadosLoginInvalidosError } from './erros.js';
import { Entrar } from './entrar.js';
import { HashSenha } from './portas.js';

const IP = '203.0.113.7';
const HASH_REAL = '$fake$conta';
const HASH_FICTICIO = '$fake$ficticio';

class HashSenhaDuble extends HashSenha {
  readonly verificar = vi.fn((senha: string, hash: string): Promise<boolean> =>
    Promise.resolve(hash === HASH_REAL && senha === 'Correta1!'),
  );
  gerar(): Promise<string> {
    return Promise.resolve(HASH_REAL);
  }
  hashFicticio(): Promise<string> {
    return Promise.resolve(HASH_FICTICIO);
  }
}

async function cenario() {
  const contas = new RepositorioContaMemoria();
  const sessoes = new RepositorioSessaoMemoria();
  const hash = new HashSenhaDuble();
  const relogio = new RelogioFixo();
  await contas.criarComConsentimentos(
    {
      nome: 'Maria',
      email: 'maria@exemplo.invalid',
      senhaHash: HASH_REAL,
      criadaEm: relogio.agora(),
    },
    [],
  );
  const limite = new LimiteMemoria();
  const caso = new Entrar(
    contas,
    sessoes,
    hash,
    new TokenAcessoFalso(),
    new GeradorRefreshFalso(),
    relogio,
    limite,
  );
  return { caso, hash, sessoes, limite, relogio };
}

describe('Entrar (R4, R5)', () => {
  it('credenciais corretas abrem sessão e devolvem acesso e refresh', async () => {
    const { caso, sessoes } = await cenario();
    const r = await caso.executar({
      email: ' Maria@Exemplo.Invalid ',
      senha: 'Correta1!',
      agente: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537',
      origem: IP,
    });
    expect(r.tokenAcesso).toMatch(/^acesso\./);
    expect(r.refresh).toHaveLength(43);
    expect(sessoes.sessoes.size).toBe(1);
    expect([...sessoes.sessoes.values()][0]?.agente).toBe('Chrome em Windows');
    expect(r.refreshExpiraEm.getTime() - new RelogioFixo().agora().getTime()).toBe(
      30 * 24 * 3600 * 1000,
    );
  });

  it('chama HashSenha.verificar exatamente UMA vez em todos os caminhos', async () => {
    const casos: Array<[string, string, boolean]> = [
      ['maria@exemplo.invalid', 'Correta1!', true], // sucesso
      ['maria@exemplo.invalid', 'Errada1!', false], // senha errada
      ['ninguem@exemplo.invalid', 'Correta1!', false], // conta inexistente
      ['isto-nao-e-email', 'Correta1!', false], // e-mail malformado
      ['maria@exemplo.invalid', 'A1!'.repeat(60), false], // senha acima do limite
    ];
    for (const [email, senha, sucesso] of casos) {
      const { caso, hash } = await cenario();
      const resultado = caso.executar({ email, senha, agente: undefined, origem: IP });
      if (sucesso) await resultado;
      else await expect(resultado).rejects.toBeInstanceOf(CredenciaisInvalidasError);
      expect(hash.verificar, `${email}`).toHaveBeenCalledTimes(1);
    }
  });

  it('conta inexistente verifica contra o hash fictício; conta existente, contra o próprio hash', async () => {
    const { caso, hash } = await cenario();
    await expect(
      caso.executar({
        email: 'ninguem@exemplo.invalid',
        senha: 'Correta1!',
        agente: undefined,
        origem: IP,
      }),
    ).rejects.toBeInstanceOf(CredenciaisInvalidasError);
    expect(hash.verificar).toHaveBeenLastCalledWith('Correta1!', HASH_FICTICIO);
    await caso.executar({
      email: 'maria@exemplo.invalid',
      senha: 'Correta1!',
      agente: undefined,
      origem: IP,
    });
    expect(hash.verificar).toHaveBeenLastCalledWith('Correta1!', HASH_REAL);
  });

  it('senha errada e e-mail inexistente dão o mesmo erro, sem abrir sessão', async () => {
    const { caso, sessoes } = await cenario();
    const erroSenha = await caso
      .executar({
        email: 'maria@exemplo.invalid',
        senha: 'Errada1!',
        agente: undefined,
        origem: IP,
      })
      .catch((e: unknown) => e);
    const erroEmail = await caso
      .executar({
        email: 'ninguem@exemplo.invalid',
        senha: 'Errada1!',
        agente: undefined,
        origem: IP,
      })
      .catch((e: unknown) => e);
    expect(erroSenha).toBeInstanceOf(CredenciaisInvalidasError);
    expect(erroEmail).toBeInstanceOf(CredenciaisInvalidasError);
    expect((erroSenha as Error).message).toBe((erroEmail as Error).message);
    expect(sessoes.sessoes.size).toBe(0);
  });

  it('campos ausentes são 400 (estrutura), sem verificar senha', async () => {
    const { caso, hash } = await cenario();
    await expect(
      caso.executar({ email: undefined, senha: undefined, agente: undefined, origem: IP }),
    ).rejects.toBeInstanceOf(DadosLoginInvalidosError);
    expect(hash.verificar).not.toHaveBeenCalled();
  });

  describe('limite de tentativas (R8)', () => {
    const erradas = (caso: Entrar, email = 'maria@exemplo.invalid', origem = IP) =>
      caso.executar({ email, senha: 'Errada1!', agente: undefined, origem });

    it('5 falhas passam (401); a 6ª é bloqueada ANTES do Argon2, mesmo com a senha certa', async () => {
      const { caso, hash } = await cenario();
      for (let i = 0; i < 5; i += 1) {
        await expect(erradas(caso)).rejects.toBeInstanceOf(CredenciaisInvalidasError);
      }
      hash.verificar.mockClear();
      const bloqueado = await caso
        .executar({
          email: 'maria@exemplo.invalid',
          senha: 'Correta1!',
          agente: undefined,
          origem: IP,
        })
        .catch((e: unknown) => e);
      expect(bloqueado).toBeInstanceOf(LimiteExcedidoError);
      expect((bloqueado as LimiteExcedidoError).retentarEmSegundos).toBe(15 * 60);
      expect(hash.verificar).not.toHaveBeenCalled();
    });

    it('conta inexistente é bloqueada com o MESMO retry (sem revelar a conta)', async () => {
      const a = await cenario();
      const b = await cenario();
      for (let i = 0; i < 5; i += 1) {
        await erradas(a.caso).catch(() => undefined);
        await erradas(b.caso, 'ninguem@exemplo.invalid').catch(() => undefined);
      }
      const ea = (await erradas(a.caso).catch((e: unknown) => e)) as LimiteExcedidoError;
      const eb = (await erradas(b.caso, 'ninguem@exemplo.invalid').catch(
        (e: unknown) => e,
      )) as LimiteExcedidoError;
      expect(ea).toBeInstanceOf(LimiteExcedidoError);
      expect(eb.retentarEmSegundos).toBe(ea.retentarEmSegundos);
    });

    it('é por e-mail + origem: outra origem ou outro e-mail não é afetado', async () => {
      const { caso } = await cenario();
      for (let i = 0; i < 6; i += 1) await erradas(caso).catch(() => undefined);
      await expect(erradas(caso)).rejects.toBeInstanceOf(LimiteExcedidoError);
      await expect(erradas(caso, 'maria@exemplo.invalid', '198.51.100.9')).rejects.toBeInstanceOf(
        CredenciaisInvalidasError,
      );
      await expect(erradas(caso, 'outra@exemplo.invalid')).rejects.toBeInstanceOf(
        CredenciaisInvalidasError,
      );
    });

    it('e-mail com caixa/espaços diferentes cai na mesma chave; e-mail malformado também é limitado', async () => {
      const { caso } = await cenario();
      for (let i = 0; i < 5; i += 1) {
        await erradas(caso, i % 2 ? ' MARIA@exemplo.invalid ' : 'maria@exemplo.invalid').catch(
          () => undefined,
        );
      }
      await expect(erradas(caso)).rejects.toBeInstanceOf(LimiteExcedidoError);
      for (let i = 0; i < 5; i += 1) await erradas(caso, 'lixo').catch(() => undefined);
      await expect(erradas(caso, 'lixo')).rejects.toBeInstanceOf(LimiteExcedidoError);
    });

    it('o sucesso zera o contador', async () => {
      const { caso } = await cenario();
      for (let i = 0; i < 4; i += 1) await erradas(caso).catch(() => undefined);
      await caso.executar({
        email: 'maria@exemplo.invalid',
        senha: 'Correta1!',
        agente: undefined,
        origem: IP,
      });
      for (let i = 0; i < 5; i += 1) {
        await expect(erradas(caso)).rejects.toBeInstanceOf(CredenciaisInvalidasError);
      }
      await expect(erradas(caso)).rejects.toBeInstanceOf(LimiteExcedidoError);
    });

    it('após o bloqueio de 15 min o login volta a ser tentado; falhas espaçadas fora da janela não acumulam', async () => {
      const { caso, relogio } = await cenario();
      for (let i = 0; i < 6; i += 1) await erradas(caso).catch(() => undefined);
      relogio.avancarMs(15 * 60 * 1000);
      await expect(erradas(caso)).rejects.toBeInstanceOf(CredenciaisInvalidasError);

      for (let i = 0; i < 8; i += 1) {
        relogio.avancarMs(15 * 60 * 1000);
        await expect(erradas(caso, 'outra@exemplo.invalid')).rejects.toBeInstanceOf(
          CredenciaisInvalidasError,
        );
      }
    });

    it('campos ausentes (400) não consomem tentativa', async () => {
      const { caso, limite } = await cenario();
      await caso
        .executar({ email: undefined, senha: undefined, agente: undefined, origem: IP })
        .catch(() => undefined);
      expect(limite.estados.size).toBe(0);
    });
  });
});
