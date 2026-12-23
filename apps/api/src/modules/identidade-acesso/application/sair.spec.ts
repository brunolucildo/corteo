import { describe, expect, it } from 'vitest';
import { GeradorRefreshFalso } from '../../../../test/identidade-dubles.js';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { RepositorioSessaoMemoria } from '../../../../test/repositorios-memoria.js';
import { abrirSessao } from '../domain/sessao.js';
import { Sair } from './sair.js';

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
  return { caso: new Sair(sessoes, refresh, relogio), sessoes, relogio, primeiro, sessaoId: id };
}

describe('Sair (R7)', () => {
  it('encerra a sessão do refresh apresentado', async () => {
    const { caso, primeiro, sessoes, sessaoId, relogio } = await cenario();
    await caso.executar(primeiro.token);
    expect(sessoes.sessoes.get(sessaoId)?.encerradaEm).toEqual(relogio.agora());
  });

  it('é idempotente: repetir não muda a data de encerramento nem dá erro', async () => {
    const { caso, primeiro, sessoes, sessaoId, relogio } = await cenario();
    await caso.executar(primeiro.token);
    const primeira = sessoes.sessoes.get(sessaoId)?.encerradaEm;
    relogio.avancarMs(60_000);
    await expect(caso.executar(primeiro.token)).resolves.toBeUndefined();
    expect(sessoes.sessoes.get(sessaoId)?.encerradaEm).toEqual(primeira);
  });

  it('refresh ausente, malformado ou desconhecido não dá erro nem encerra nada', async () => {
    const { caso, sessoes, sessaoId } = await cenario();
    for (const token of [undefined, '', 'lixo', `r${'9'.repeat(42)}`]) {
      await expect(caso.executar(token)).resolves.toBeUndefined();
    }
    expect(sessoes.sessoes.get(sessaoId)?.encerradaEm).toBeNull();
  });

  it('funciona mesmo com o acesso expirado (só o refresh importa)', async () => {
    const { caso, primeiro, relogio, sessoes, sessaoId } = await cenario();
    relogio.avancarMs(2 * 60 * 60 * 1000);
    await caso.executar(primeiro.token);
    expect(sessoes.sessoes.get(sessaoId)?.encerradaEm).not.toBeNull();
  });
});
