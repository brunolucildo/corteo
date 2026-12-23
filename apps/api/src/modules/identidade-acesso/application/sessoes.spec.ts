import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { RepositorioSessaoMemoria } from '../../../../test/repositorios-memoria.js';
import { abrirSessao } from '../domain/sessao.js';
import { EncerrarSessao } from './encerrar-sessao.js';
import { SessaoNaoEncontradaError } from './erros.js';
import { ListarSessoes } from './listar-sessoes.js';

const CONTA_A = '11111111-1111-4111-8111-111111111111';
const CONTA_B = '22222222-2222-4222-8222-222222222222';

async function cenario() {
  const sessoes = new RepositorioSessaoMemoria();
  const relogio = new RelogioFixo();
  const abrir = async (conta: string, agente: string, hash: string) => {
    relogio.avancarMs(1000);
    return (
      await sessoes.abrir(
        abrirSessao(conta, agente, relogio.agora()),
        hash,
        relogio.agora(),
        'hash-senha',
      )
    ).id;
  };
  const a1 = await abrir(CONTA_A, 'Chrome em Windows', 'h1');
  const a2 = await abrir(CONTA_A, 'Safari em iOS', 'h2');
  const b1 = await abrir(CONTA_B, 'Firefox em Linux', 'h3');
  return {
    sessoes,
    relogio,
    a1,
    a2,
    b1,
    listar: new ListarSessoes(sessoes, relogio),
    encerrar: new EncerrarSessao(sessoes, relogio),
  };
}

describe('ListarSessoes (R7)', () => {
  it('lista só as sessões ativas da própria conta, a mais recente primeiro, marcando a atual', async () => {
    const { listar, a1, a2 } = await cenario();
    const itens = await listar.executar(CONTA_A, a1);
    expect(itens.map((s) => s.id)).toEqual([a2, a1]);
    expect(itens.map((s) => s.atual)).toEqual([false, true]);
    expect(itens.map((s) => s.agente)).toEqual(['Safari em iOS', 'Chrome em Windows']);
  });

  it('não lista sessões encerradas nem expiradas', async () => {
    const { listar, encerrar, a1, a2, relogio } = await cenario();
    await encerrar.executar(CONTA_A, a2);
    expect((await listar.executar(CONTA_A, a1)).map((s) => s.id)).toEqual([a1]);
    relogio.avancarMs(31 * 24 * 3600 * 1000);
    expect(await listar.executar(CONTA_A, a1)).toEqual([]);
  });
});

describe('EncerrarSessao (R7)', () => {
  it('encerra só a sessão indicada; a outra da mesma conta segue ativa', async () => {
    const { encerrar, sessoes, a1, a2 } = await cenario();
    await encerrar.executar(CONTA_A, a1);
    expect(sessoes.sessoes.get(a1)?.encerradaEm).not.toBeNull();
    expect(sessoes.sessoes.get(a2)?.encerradaEm).toBeNull();
  });

  it('sessão de outra conta ou inexistente ou id inválido: SessaoNaoEncontradaError, sem efeito', async () => {
    const { encerrar, sessoes, b1 } = await cenario();
    for (const id of [b1, '33333333-3333-4333-8333-333333333333', 'nao-e-uuid', "' or 1=1 --"]) {
      await expect(encerrar.executar(CONTA_A, id)).rejects.toBeInstanceOf(SessaoNaoEncontradaError);
    }
    expect(sessoes.sessoes.get(b1)?.encerradaEm).toBeNull();
  });

  it('repetir o encerramento da própria sessão é idempotente', async () => {
    const { encerrar, a1 } = await cenario();
    await encerrar.executar(CONTA_A, a1);
    await expect(encerrar.executar(CONTA_A, a1)).resolves.toBeUndefined();
  });
});
