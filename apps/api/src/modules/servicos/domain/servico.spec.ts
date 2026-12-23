import { describe, expect, it } from 'vitest';
import { podeDesativarCategoria } from './categoria.js';
import { DadosCatalogoInvalidosError } from './erros.js';
import {
  categoriaAExigir,
  diferencasServico,
  validarAlteracaoServico,
  validarServico,
  type EntradaServico,
} from './servico.js';

const valido: EntradaServico = {
  categoriaId: '00000000-0000-4000-8000-000000000001',
  nome: 'Corte',
  descricao: undefined,
  precoCentavos: 4500,
  duracaoMinutos: 30,
  tempoAdicionalMinutos: 0,
};

function camposRecusados(entrada: EntradaServico): string[] {
  try {
    validarServico(entrada);
  } catch (erro) {
    if (erro instanceof DadosCatalogoInvalidosError) return erro.erros.map((e) => e.campo);
    throw erro;
  }
  return [];
}

describe('validação do serviço', () => {
  it('aceita dados válidos, inclusive preço zero e os tetos', () => {
    expect(validarServico(valido)).toEqual({ ...valido, descricao: null });
    expect(
      camposRecusados({
        ...valido,
        precoCentavos: 0,
        duracaoMinutos: 1440,
        tempoAdicionalMinutos: 1440,
      }),
    ).toEqual([]);
    expect(camposRecusados({ ...valido, precoCentavos: 10_000_000 })).toEqual([]);
  });

  it('recusa preço negativo, decimal, texto e acima do teto', () => {
    for (const precoCentavos of [-1, 45.5, '4500', null, 10_000_001]) {
      expect(camposRecusados({ ...valido, precoCentavos })).toEqual(['precoCentavos']);
    }
  });

  it('recusa duração menor ou igual a zero e tempo adicional negativo', () => {
    for (const duracaoMinutos of [0, -5, 1.5, '30', 1441]) {
      expect(camposRecusados({ ...valido, duracaoMinutos })).toEqual(['duracaoMinutos']);
    }
    expect(camposRecusados({ ...valido, tempoAdicionalMinutos: -1 })).toEqual([
      'tempoAdicionalMinutos',
    ]);
  });

  it('devolve todos os erros de campo de uma vez', () => {
    expect(
      camposRecusados({
        categoriaId: 'x',
        nome: '',
        descricao: 3,
        precoCentavos: -1,
        duracaoMinutos: 0,
        tempoAdicionalMinutos: undefined,
      }),
    ).toEqual([
      'categoriaId',
      'nome',
      'descricao',
      'precoCentavos',
      'duracaoMinutos',
      'tempoAdicionalMinutos',
    ]);
  });
});

describe('alteração do serviço', () => {
  const nada: EntradaServico = {
    categoriaId: undefined,
    nome: undefined,
    descricao: undefined,
    precoCentavos: undefined,
    duracaoMinutos: undefined,
    tempoAdicionalMinutos: undefined,
  };

  it('valida só os campos enviados e aceita null só na descrição', () => {
    expect(validarAlteracaoServico({ ...nada, precoCentavos: 5000 })).toEqual({
      precoCentavos: 5000,
    });
    expect(validarAlteracaoServico({ ...nada, descricao: null })).toEqual({ descricao: null });
    expect(() => validarAlteracaoServico({ ...nada, nome: null })).toThrow(
      DadosCatalogoInvalidosError,
    );
    expect(() => validarAlteracaoServico(nada)).toThrow(DadosCatalogoInvalidosError);
  });

  it('só devolve o que de fato muda', () => {
    const atual = validarServico(valido);
    expect(diferencasServico(atual, { nome: 'Corte', precoCentavos: 5000 })).toEqual({
      precoCentavos: 5000,
    });
    expect(diferencasServico(atual, { nome: 'Corte', descricao: null })).toEqual({});
  });
});

describe('ativação e categoria', () => {
  const atual = { categoriaId: 'categoria-atual' };

  it('exige categoria ativa na troca e na reativação, não na desativação', () => {
    expect(categoriaAExigir(atual, { categoriaId: 'nova', ativo: true })).toEqual({
      categoriaId: 'nova',
      motivo: 'troca',
    });
    expect(categoriaAExigir(atual, { ativo: true })).toEqual({
      categoriaId: 'categoria-atual',
      motivo: 'reativacao',
    });
    expect(categoriaAExigir(atual, { ativo: false })).toBeUndefined();
  });

  it('categoria só é desativada sem serviços ativos', () => {
    expect(podeDesativarCategoria(0)).toBe(true);
    expect(podeDesativarCategoria(1)).toBe(false);
  });
});
