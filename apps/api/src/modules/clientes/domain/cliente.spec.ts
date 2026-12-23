import { describe, expect, it } from 'vitest';
import { gerarCpf, pontuarCpf } from '../../../../test/cpf-ficticio.js';
import {
  diferencasCliente,
  validarAlteracaoCliente,
  validarCliente,
  type DadosCliente,
  type EntradaCliente,
} from './cliente.js';
import { DadosClienteInvalidosError } from './erros.js';

// Dados FICTÍCIOS.
const HOJE = '2026-12-23';
const NADA: EntradaCliente = {
  nome: undefined,
  telefone: undefined,
  email: undefined,
  cpf: undefined,
  dataNascimento: undefined,
  ativo: undefined,
};
const entrada = (campos: Partial<EntradaCliente>): EntradaCliente => ({ ...NADA, ...campos });

function camposComErro(executar: () => unknown): string[] {
  try {
    executar();
  } catch (erro) {
    if (erro instanceof DadosClienteInvalidosError) return erro.erros.map((e) => e.campo);
    throw erro;
  }
  return [];
}

describe('validarCliente', () => {
  it('só o nome basta: nasce ativo, com os opcionais nulos', () => {
    expect(validarCliente(entrada({ nome: '  Cliente   Ficticio ' }), HOJE)).toEqual({
      nome: 'Cliente Ficticio',
      telefone: null,
      email: null,
      cpf: null,
      dataNascimento: null,
      ativo: true,
    });
  });

  it('normaliza todos os campos', () => {
    const cpf = gerarCpf();
    expect(
      validarCliente(
        entrada({
          nome: 'Cliente Ficticio',
          telefone: '(11) 90000-0000',
          email: ' Cliente@Exemplo.INVALID ',
          cpf: pontuarCpf(cpf),
          dataNascimento: '1990-02-28',
          ativo: false,
        }),
        HOJE,
      ),
    ).toEqual({
      nome: 'Cliente Ficticio',
      telefone: '+5511900000000',
      email: 'cliente@exemplo.invalid',
      cpf,
      dataNascimento: '1990-02-28',
      ativo: false,
    });
  });

  it.each([null, '', '   '])('opcional %j é ausência', (vazio) => {
    const dados = validarCliente(
      entrada({ nome: 'A', telefone: vazio, email: vazio, cpf: vazio, dataNascimento: vazio }),
      HOJE,
    );
    expect(dados).toMatchObject({ telefone: null, email: null, cpf: null, dataNascimento: null });
  });

  it('aponta todos os campos inválidos de uma vez, sem repetir o valor', () => {
    const ruim = entrada({
      nome: '  ',
      telefone: 'abc',
      email: 'sem-arroba',
      cpf: '123',
      dataNascimento: '23/12/2000',
      ativo: 'sim',
    });
    expect(camposComErro(() => validarCliente(ruim, HOJE))).toEqual([
      'nome',
      'telefone',
      'email',
      'cpf',
      'dataNascimento',
      'ativo',
    ]);
    try {
      validarCliente(ruim, HOJE);
    } catch (erro) {
      expect(JSON.stringify((erro as DadosClienteInvalidosError).erros)).not.toContain(
        'sem-arroba',
      );
    }
  });

  it.each(['1900-01-01', HOJE])('aceita o nascimento no limite %s', (data) => {
    expect(validarCliente(entrada({ nome: 'A', dataNascimento: data }), HOJE).dataNascimento).toBe(
      data,
    );
  });

  it.each(['1899-12-31', '2026-12-24', '2026-02-30', '2001-02-29', 20000101])(
    'recusa o nascimento %j',
    (data) => {
      const pedido = entrada({ nome: 'A', dataNascimento: data });
      expect(camposComErro(() => validarCliente(pedido, HOJE))).toEqual(['dataNascimento']);
    },
  );
});

describe('validarAlteracaoCliente', () => {
  it('leva só o que foi enviado; nulo ou vazio limpa o opcional', () => {
    expect(validarAlteracaoCliente(entrada({ telefone: null, email: '' }), HOJE)).toEqual({
      telefone: null,
      email: null,
    });
    expect(validarAlteracaoCliente(entrada({ ativo: false }), HOJE)).toEqual({ ativo: false });
  });

  it('sem nenhum campo, o erro vai no nome', () => {
    expect(camposComErro(() => validarAlteracaoCliente(NADA, HOJE))).toEqual(['nome']);
  });

  it.each([null, ''])('nome %j não pode ser limpo', (nome) => {
    expect(camposComErro(() => validarAlteracaoCliente(entrada({ nome }), HOJE))).toEqual(['nome']);
  });

  it('ativo nulo é inválido', () => {
    expect(camposComErro(() => validarAlteracaoCliente(entrada({ ativo: null }), HOJE))).toEqual([
      'ativo',
    ]);
  });
});

describe('diferencasCliente', () => {
  const atual: DadosCliente = {
    nome: 'Cliente Ficticio',
    telefone: null,
    email: 'cliente@exemplo.invalid',
    cpf: null,
    dataNascimento: null,
    ativo: true,
  };

  it('devolve só o que muda', () => {
    expect(
      diferencasCliente(atual, {
        nome: atual.nome,
        telefone: null,
        email: null,
        ativo: false,
      }),
    ).toEqual({ email: null, ativo: false });
  });

  it('igual ao atual é vazio', () => {
    expect(diferencasCliente(atual, { ...atual })).toEqual({});
  });
});
