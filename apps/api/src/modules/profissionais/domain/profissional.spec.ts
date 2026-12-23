import { describe, expect, it } from 'vitest';
import { DadosProfissionalInvalidosError } from './erros.js';
import {
  diferencaDeServicos,
  diferencasProfissional,
  validarAlteracaoProfissional,
  validarProfissional,
} from './profissional.js';

function campos(executar: () => unknown): string[] {
  try {
    executar();
  } catch (erro) {
    if (erro instanceof DadosProfissionalInvalidosError) return erro.erros.map((e) => e.campo);
    throw erro;
  }
  return [];
}

describe('cadastro de profissional', () => {
  it('normaliza o nome e nasce ativo quando o estado não é enviado', () => {
    const semServicos = { ativo: undefined, servicoIds: undefined };
    expect(validarProfissional({ ...semServicos, nomeExibicao: '  Zé   Fictício ' })).toEqual({
      dados: { nomeExibicao: 'Zé Fictício', ativo: true },
      servicoIds: [],
    });
    const inativo = { nomeExibicao: 'a'.repeat(120), ativo: false, servicoIds: [] };
    expect(validarProfissional(inativo).dados.ativo).toBe(false);
  });

  it('recusa todos os campos inválidos de uma vez', () => {
    for (const nomeExibicao of ['  ', undefined, 1, 'a'.repeat(121)]) {
      const entrada = { nomeExibicao, ativo: 'sim', servicoIds: undefined };
      expect(campos(() => validarProfissional(entrada))).toEqual(['nomeExibicao', 'ativo']);
    }
    const nulos = { nomeExibicao: 'Ana', ativo: null, servicoIds: null };
    expect(campos(() => validarProfissional(nulos))).toEqual(['ativo', 'servicoIds']);
  });
});

describe('alteração de profissional', () => {
  const vazia = { nomeExibicao: undefined, ativo: undefined, servicoIds: undefined };

  it('só valida os campos enviados e exige ao menos um', () => {
    expect(validarAlteracaoProfissional({ ...vazia, ativo: false })).toEqual({
      dados: { ativo: false },
    });
    expect(campos(() => validarAlteracaoProfissional(vazia))).toEqual(['nomeExibicao']);
    const invalida = { nomeExibicao: null, ativo: 0, servicoIds: 'x' };
    expect(campos(() => validarAlteracaoProfissional(invalida))).toEqual([
      'nomeExibicao',
      'ativo',
      'servicoIds',
    ]);
  });

  it('só considera mudança o que difere do atual', () => {
    const atual = { nomeExibicao: 'Ana', ativo: true };
    expect(diferencasProfissional(atual, { nomeExibicao: 'Ana', ativo: true })).toEqual({});
    expect(diferencasProfissional(atual, { nomeExibicao: 'Ana', ativo: false })).toEqual({
      ativo: false,
    });
  });
});

describe('serviços executados', () => {
  const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const entrada = (servicoIds: unknown) => ({
    nomeExibicao: undefined,
    ativo: undefined,
    servicoIds,
  });

  it('normaliza os ids e aceita lista vazia', () => {
    expect(validarAlteracaoProfissional(entrada([ID.toUpperCase()])).servicoIds).toEqual([ID]);
    expect(validarAlteracaoProfissional(entrada([])).servicoIds).toEqual([]);
  });

  it('recusa id malformado, repetição e mais de 200', () => {
    const muitos = Array.from(
      { length: 201 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    for (const ids of [['x'], [1], [ID, ID.toUpperCase()], muitos, ID]) {
      expect(campos(() => validarAlteracaoProfissional(entrada(ids)))).toEqual(['servicoIds']);
    }
  });

  it('separa o que entra do que sai', () => {
    expect(diferencaDeServicos(['a', 'b'], ['b', 'c'])).toEqual({
      adicionar: ['c'],
      remover: ['a'],
    });
  });
});
