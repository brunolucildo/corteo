import type { Profissional } from '@corteo/cliente-api';
import { describe, expect, it } from 'vitest';
import { alteracoesDoProfissional, lerTodasAsPaginas, opcoesDeServico } from './dados-profissional';

const profissional: Profissional = {
  id: 'p',
  nomeExibicao: 'Barbeiro Exemplo',
  ativo: true,
  servicos: [
    { id: 'a', nome: 'Corte', ativo: true },
    { id: 'b', nome: 'Barba', ativo: false },
  ],
  criadoEm: '2026-01-01T00:00:00.000Z',
  atualizadoEm: '2026-01-01T00:00:00.000Z',
};

describe('lerTodasAsPaginas', () => {
  it('junta as páginas até o total', async () => {
    const paginas = [[1, 2], [3]];
    const resultado = await lerTodasAsPaginas((pagina) =>
      Promise.resolve({ ok: true, dados: { itens: paginas[pagina - 1] ?? [], total: 3 } }),
    );
    expect(resultado).toEqual({ ok: true, dados: [1, 2, 3] });
  });

  it('para no primeiro erro', async () => {
    const erro = { ok: false, erro: { tipo: 'indisponivel' } } as const;
    expect(await lerTodasAsPaginas(() => Promise.resolve(erro))).toEqual(erro);
  });
});

describe('opcoesDeServico', () => {
  it('acrescenta só os inativos já marcados', () => {
    const ativos = [{ id: 'a', nome: 'Corte', ativo: true }];
    expect(opcoesDeServico(ativos, profissional.servicos).map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('serviço marcado que estava ativo e saiu da lista de ativos continua como inativo', () => {
    // O profissional tem "Corte" marcado com ativo:true, mas a lista recarregada só traz "Barba".
    const doProfissional = [{ id: 'c', nome: 'Corte', ativo: true }];
    const ativosRecarregados = [{ id: 'd', nome: 'Barba', ativo: true }];
    expect(opcoesDeServico(ativosRecarregados, doProfissional)).toEqual([
      { id: 'd', nome: 'Barba', ativo: true },
      { id: 'c', nome: 'Corte', ativo: false },
    ]);
  });
});

describe('alteracoesDoProfissional', () => {
  it('ignora a ordem dos serviços', () => {
    const dados = { nomeExibicao: 'Barbeiro Exemplo', servicoIds: ['b', 'a'] };
    expect(alteracoesDoProfissional(profissional, dados)).toEqual({});
  });

  it('envia só o que mudou', () => {
    const dados = { nomeExibicao: 'Outro', servicoIds: ['a'] };
    expect(alteracoesDoProfissional(profissional, dados)).toEqual(dados);
  });
});
