import { describe, expect, it } from 'vitest';
import {
  abrirSessao,
  decidirRenovacao,
  DURACAO_SESSAO_MS,
  sessaoAtiva,
  type RefreshRegistrado,
  type Sessao,
} from './sessao.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');

function sessao(sobrescrever: Partial<Sessao> = {}): Sessao {
  return {
    id: 's1',
    contaId: 'c1',
    agente: 'Chrome em Windows',
    criadaEm: AGORA,
    expiraEm: new Date(AGORA.getTime() + DURACAO_SESSAO_MS),
    encerradaEm: null,
    ...sobrescrever,
  };
}

function refresh(usadoEm: Date | null = null): RefreshRegistrado {
  return { hash: 'h', sessaoId: 's1', emitidoEm: AGORA, usadoEm };
}

describe('abrirSessao', () => {
  it('expira 30 dias depois do login (prazo absoluto)', () => {
    const nova = abrirSessao('c1', 'Chrome em Windows', AGORA);
    expect(nova.expiraEm.getTime() - nova.criadaEm.getTime()).toBe(30 * 24 * 3600 * 1000);
  });
});

describe('sessaoAtiva', () => {
  it('ativa até o instante de expiração (exclusivo) e enquanto não encerrada', () => {
    const s = sessao();
    expect(sessaoAtiva(s, AGORA)).toBe(true);
    expect(sessaoAtiva(s, s.expiraEm)).toBe(false);
    expect(sessaoAtiva(sessao({ encerradaEm: AGORA }), AGORA)).toBe(false);
  });
});

describe('decidirRenovacao', () => {
  it('refresh novo em sessão ativa gira', () => {
    expect(decidirRenovacao(sessao(), refresh(), AGORA)).toBe('renovar');
  });

  it('refresh já usado em sessão ativa é reuso', () => {
    expect(decidirRenovacao(sessao(), refresh(AGORA), AGORA)).toBe('reuso');
  });

  it('sessão encerrada ou expirada recusa, mesmo com refresh não usado ou usado', () => {
    expect(decidirRenovacao(sessao({ encerradaEm: AGORA }), refresh(), AGORA)).toBe('recusar');
    expect(decidirRenovacao(sessao({ encerradaEm: AGORA }), refresh(AGORA), AGORA)).toBe('recusar');
    const depois = new Date(AGORA.getTime() + DURACAO_SESSAO_MS);
    expect(decidirRenovacao(sessao(), refresh(), depois)).toBe('recusar');
  });
});
