import { describe, expect, it } from 'vitest';
import { GeradorRefreshFalso, TokenAcessoFalso } from '../../../../test/identidade-dubles.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { RepositorioSessaoMemoria } from '../../../../test/repositorios-memoria.js';
import { abrirSessao } from '../domain/sessao.js';
import { RefreshInvalidoError } from './erros.js';
import { RenovarSessao } from './renovar-sessao.js';

const CONTA = '11111111-1111-4111-8111-111111111111';

async function cenario() {
  const sessoes = new RepositorioSessaoMemoria();
  const relogio = new RelogioFixo();
  const refresh = new GeradorRefreshFalso();
  const primeiro = refresh.gerar();
  const { id } = await sessoes.abrir(
    abrirSessao(CONTA, 'Chrome em Windows', relogio.agora()),
    primeiro.hash,
    relogio.agora(),
    'hash-senha',
  );
  const caso = new RenovarSessao(sessoes, new TokenAcessoFalso(), refresh, relogio);
  return { caso, sessoes, relogio, primeiro, sessaoId: id };
}

describe('RenovarSessao (R6)', () => {
  it('gira: devolve novo refresh e acesso, e o refresh antigo fica usado', async () => {
    const { caso, primeiro, sessoes } = await cenario();
    const r = await caso.executar(primeiro.token);
    expect(r.refresh).not.toBe(primeiro.token);
    expect(r.tokenAcesso).toMatch(/^acesso\./);
    expect(sessoes.refreshes.get(primeiro.hash)?.usadoEm).not.toBeNull();
    expect(sessoes.refreshes.size).toBe(2);
  });

  it('o prazo absoluto de 30 dias não é estendido pela rotação', async () => {
    const { caso, primeiro, relogio, sessoes, sessaoId } = await cenario();
    relogio.avancarMs(10 * 24 * 3600 * 1000);
    const r = await caso.executar(primeiro.token);
    expect(r.refreshExpiraEm).toEqual(sessoes.sessoes.get(sessaoId)?.expiraEm);
  });

  it('reuso: lança 401 e a sessão fica encerrada, inclusive para o refresh novo', async () => {
    const { caso, primeiro, sessoes, sessaoId } = await cenario();
    const novo = await caso.executar(primeiro.token);
    await expect(caso.executar(primeiro.token)).rejects.toBeInstanceOf(RefreshInvalidoError);
    expect(sessoes.sessoes.get(sessaoId)?.encerradaEm).not.toBeNull();
    await expect(caso.executar(novo.refresh)).rejects.toBeInstanceOf(RefreshInvalidoError);
  });

  it('token desconhecido, malformado ou ausente: 401 sem efeito', async () => {
    const { caso, sessoes, sessaoId } = await cenario();
    for (const ruim of [undefined, '', 'curto', 'x'.repeat(43), 'é'.repeat(43)]) {
      await expect(caso.executar(ruim)).rejects.toBeInstanceOf(RefreshInvalidoError);
    }
    expect(sessoes.sessoes.get(sessaoId)?.encerradaEm).toBeNull();
  });

  it('refresh de sessão expirada é recusado', async () => {
    const { caso, primeiro, relogio } = await cenario();
    relogio.avancarMs(31 * 24 * 3600 * 1000);
    await expect(caso.executar(primeiro.token)).rejects.toBeInstanceOf(RefreshInvalidoError);
  });
});
