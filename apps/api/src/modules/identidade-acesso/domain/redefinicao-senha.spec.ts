import { describe, expect, it } from 'vitest';
import {
  DURACAO_REDEFINICAO_MS,
  montarLinkRedefinicao,
  montarMensagemRedefinicao,
  novaRedefinicao,
  redefinicaoUtilizavel,
  type RedefinicaoRegistrada,
} from './redefinicao-senha.js';
import {
  partesLimiteRedefinicaoConta,
  partesLimiteRedefinicaoOrigem,
  REGRA_LIMITE_REDEFINICAO_CONTA,
  REGRA_LIMITE_REDEFINICAO_ORIGEM,
} from './limites.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');
const HASH = 'a'.repeat(64);

function registrada(sobrescrever: Partial<RedefinicaoRegistrada> = {}): RedefinicaoRegistrada {
  return {
    ...novaRedefinicao('conta-1', HASH, AGORA),
    usadoEm: null,
    invalidadaEm: null,
    ...sobrescrever,
  };
}

describe('redefinição de senha (domínio)', () => {
  it('vale exatamente 1 hora a partir da criação', () => {
    const nova = novaRedefinicao('conta-1', HASH, AGORA);
    expect(DURACAO_REDEFINICAO_MS).toBe(3_600_000);
    expect(nova.criadaEm).toEqual(AGORA);
    expect(nova.expiraEm.getTime() - AGORA.getTime()).toBe(3_600_000);
  });

  it('é utilizável até o último milissegundo antes de expirar', () => {
    const r = registrada();
    expect(redefinicaoUtilizavel(r, AGORA)).toBe(true);
    expect(redefinicaoUtilizavel(r, new Date(r.expiraEm.getTime() - 1))).toBe(true);
    expect(redefinicaoUtilizavel(r, r.expiraEm)).toBe(false);
    expect(redefinicaoUtilizavel(r, new Date(r.expiraEm.getTime() + 1))).toBe(false);
  });

  it('usada ou invalidada nunca é utilizável (uso único e novo pedido)', () => {
    expect(redefinicaoUtilizavel(registrada({ usadoEm: AGORA }), AGORA)).toBe(false);
    expect(redefinicaoUtilizavel(registrada({ invalidadaEm: AGORA }), AGORA)).toBe(false);
  });

  it('o link usa só a base informada e põe o token no FRAGMENTO (nunca na query)', () => {
    const link = montarLinkRedefinicao('https://corteo.exemplo.invalid', 'TOKEN_FICTICIO');
    expect(link).toBe('https://corteo.exemplo.invalid/redefinir-senha#token=TOKEN_FICTICIO');
    expect(new URL(link).search).toBe('');
    expect(() => montarLinkRedefinicao(undefined, 'x')).toThrow('web_origem_ausente');
    expect(() => montarLinkRedefinicao('', 'x')).toThrow('web_origem_ausente');
  });

  it('a mensagem é pt-BR, traz só o link e não cita e-mail nem nome', () => {
    const link = 'https://corteo.exemplo.invalid/redefinir-senha#token=TOKEN_FICTICIO';
    const { assunto, corpo } = montarMensagemRedefinicao(link);
    expect(assunto).toContain('Redefinição de senha');
    expect(corpo).toContain(link);
    expect(corpo).toContain('1 hora');
    expect(corpo).not.toMatch(/@/);
  });

  it('limites: 3 por hora por conta (só e-mail, sem IP) e 10 por hora por origem', () => {
    expect(REGRA_LIMITE_REDEFINICAO_CONTA).toMatchObject({
      escopo: 'redefinicao_conta',
      maximo: 3,
      janelaMs: 3_600_000,
      bloqueioMs: 3_600_000,
    });
    expect(REGRA_LIMITE_REDEFINICAO_ORIGEM).toMatchObject({
      escopo: 'redefinicao_origem',
      maximo: 10,
      janelaMs: 3_600_000,
    });
    expect(partesLimiteRedefinicaoConta('a@exemplo.invalid')).toEqual(['a@exemplo.invalid']);
    expect(partesLimiteRedefinicaoOrigem('203.0.113.9')).toEqual(['203.0.113.9']);
    expect(partesLimiteRedefinicaoOrigem('')).toEqual(['desconhecida']);
  });
});
