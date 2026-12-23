import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import { ConexoesTempoReal, type DadosDaConexao } from './conexoes.js';
import type { EventoTempoReal, MotivoEncerramento } from './contrato.js';

// Relógio fixo e `pulsar()`: nada espera de verdade. Dados FICTÍCIOS.
function cenario(revalidar: () => Promise<MotivoEncerramento | undefined> = async () => undefined) {
  const relogio = new RelogioFixo();
  let n = 0;
  const conexoes = new ConexoesTempoReal(relogio, revalidar, () => `id-${++n}`);
  const abrir = (extra: Partial<DadosDaConexao> = {}) => {
    const recebidos: EventoTempoReal[] = [];
    const conexao = { recebidos, batimentos: 0, concluida: false, remover: () => {} };
    conexao.remover = conexoes.registrar(
      {
        barbeariaId: 'barbearia-a',
        contaId: 'conta-1',
        papel: 'administrador',
        fuso: 'UTC',
        token: 'token-ficticio',
        expiraEm: new Date(relogio.agora().getTime() + 900_000),
        ...extra,
      },
      {
        enviar: (evento) => recebidos.push(evento),
        pulsar: () => conexao.batimentos++,
        concluir: () => (conexao.concluida = true),
      },
    );
    return conexao;
  };
  const avancar = (ms: number) => relogio.avancarMs(ms);
  const publicar = () =>
    conexoes.publicar('barbearia-a', () => [
      {
        destino: { tipo: 'barbearia', barbeariaId: 'barbearia-a' },
        evento: {
          id: 'evento',
          tipo: 'disponibilidade.alterada',
          instante: relogio.agora().toISOString(),
          profissionalId: 'p-1',
          dataInicio: null,
          dataFim: null,
        },
      },
    ]);
  const tipos = (c: { recebidos: EventoTempoReal[] }) => c.recebidos.map((e) => e.tipo);
  const motivo = (c: { recebidos: EventoTempoReal[] }) => {
    const ultimo = c.recebidos.at(-1);
    return ultimo?.tipo === 'conexao.encerrada' ? ultimo.motivo : undefined;
  };
  return { conexoes, abrir, avancar, publicar, tipos, motivo };
}

describe('conexões do tempo real', () => {
  it('registrar envia conexao.aberta e publicar entrega depois dela', () => {
    const { abrir, publicar, tipos } = cenario();
    const c = abrir();
    publicar();
    expect(tipos(c)).toEqual(['conexao.aberta', 'disponibilidade.alterada']);
  });

  it('removida pelo cliente, não recebe mais', () => {
    const { conexoes, abrir, publicar, tipos } = cenario();
    const c = abrir();
    c.remover();
    publicar();
    expect(tipos(c)).toEqual(['conexao.aberta']);
    expect(conexoes.total).toBe(0);
  });

  it('a falha de uma conexão não afeta as outras', () => {
    const { conexoes, abrir, publicar, tipos } = cenario();
    conexoes.registrar(
      {
        barbeariaId: 'barbearia-a',
        contaId: 'conta-2',
        papel: 'administrador',
        fuso: 'UTC',
        token: 't',
        expiraEm: new Date('2999-01-01'),
      },
      {
        enviar: () => {
          throw new Error('quebrada');
        },
        pulsar: () => {},
        concluir: () => {},
      },
    );
    const c = abrir();
    publicar();
    expect(tipos(c)).toEqual(['conexao.aberta', 'disponibilidade.alterada']);
    expect(conexoes.total).toBe(1);
  });

  it('nada é entregue depois de expiraEm, mesmo antes do temporizador', () => {
    const { conexoes, abrir, avancar, publicar, tipos, motivo } = cenario();
    const c = abrir();
    avancar(900_000);
    publicar();
    expect(tipos(c)).toEqual(['conexao.aberta', 'conexao.encerrada']);
    expect(motivo(c)).toBe('sessao_expirada');
    expect(c.concluida).toBe(true);
    expect(conexoes.total).toBe(0);
  });

  it('pulsar encerra a vencida com o motivo', async () => {
    const { conexoes, abrir, avancar, motivo } = cenario();
    const c = abrir();
    avancar(900_000);
    await conexoes.pulsar();
    expect(motivo(c)).toBe('sessao_expirada');
    expect(c.batimentos).toBe(0);
  });

  it('manda o batimento e revalida a cada 25 s, não antes', async () => {
    let revalidacoes = 0;
    const { conexoes, abrir, avancar } = cenario(async () => {
      revalidacoes++;
      return undefined;
    });
    const c = abrir();
    avancar(20_000);
    await conexoes.pulsar();
    expect([c.batimentos, revalidacoes]).toEqual([0, 0]);
    avancar(5_000);
    await conexoes.pulsar();
    expect([c.batimentos, revalidacoes]).toEqual([1, 1]);
    avancar(5_000);
    await conexoes.pulsar();
    expect(c.batimentos).toBe(1);
    avancar(20_000);
    await conexoes.pulsar();
    expect(c.batimentos).toBe(2);
    expect(c.concluida).toBe(false);
  });

  it.each<MotivoEncerramento>(['sessao_expirada', 'acesso_alterado', 'servidor'])(
    'a revalidação que devolve %s encerra com esse motivo',
    async (esperado) => {
      const { conexoes, abrir, avancar, motivo } = cenario(async () => esperado);
      const c = abrir();
      avancar(25_000);
      await conexoes.pulsar();
      expect(motivo(c)).toBe(esperado);
      expect(conexoes.total).toBe(0);
    },
  );

  it('revalidação que lança encerra (falha fechada)', async () => {
    const { conexoes, abrir, avancar, motivo } = cenario(async () => {
      throw new Error('banco fora');
    });
    const c = abrir();
    avancar(25_000);
    await conexoes.pulsar();
    expect(motivo(c)).toBe('servidor');
  });

  it('a 6ª conexão da conta derruba a mais antiga, somando barbearias', () => {
    const { conexoes, abrir, tipos, motivo } = cenario();
    const primeira = abrir();
    const demais = [1, 2, 3, 4].map((n) => abrir({ barbeariaId: `barbearia-${n}` }));
    const outraConta = abrir({ contaId: 'conta-2' });
    expect(primeira.concluida).toBe(false);
    const sexta = abrir();
    expect(motivo(primeira)).toBe('limite');
    expect(primeira.concluida).toBe(true);
    for (const c of [...demais, outraConta, sexta]) expect(tipos(c)).toEqual(['conexao.aberta']);
    expect(conexoes.total).toBe(6);
  });

  it('encerrarTodas encerra com "servidor" e recusa as que chegarem depois', () => {
    const { conexoes, abrir, motivo } = cenario();
    const c = abrir();
    conexoes.encerrarTodas();
    const tardia = abrir();
    expect(motivo(c)).toBe('servidor');
    expect(motivo(tardia)).toBe('servidor');
    expect(tardia.concluida).toBe(true);
    expect(conexoes.total).toBe(0);
  });
});
