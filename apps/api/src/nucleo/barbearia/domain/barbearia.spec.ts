import { describe, expect, it } from 'vitest';
import { novaBarbearia } from './barbearia.js';
import {
  CodigoEntradaInvalidoError,
  FusoHorarioInvalidoError,
  NomeBarbeariaInvalidoError,
} from './erros.js';

describe('nova barbearia', () => {
  it('nasce ativa, com nome aparado, fuso validado e código gerado quando não informado', () => {
    const b = novaBarbearia({ nome: '  Barbearia Fictícia ', fusoHorario: 'America/Sao_Paulo' });
    expect(b).toMatchObject({
      nome: 'Barbearia Fictícia',
      fusoHorario: 'America/Sao_Paulo',
      ativa: true,
    });
    expect(b.codigoEntrada).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
  });

  it('usa e normaliza o código informado', () => {
    expect(
      novaBarbearia({ nome: 'X', fusoHorario: 'UTC', codigoEntrada: 'abcd2345' }).codigoEntrada,
    ).toBe('ABCD2345');
  });

  it('recusa nome vazio, fuso inválido e código inválido', () => {
    expect(() => novaBarbearia({ nome: '  ', fusoHorario: 'UTC' })).toThrow(
      NomeBarbeariaInvalidoError,
    );
    expect(() => novaBarbearia({ nome: 'X', fusoHorario: 'Marte/Olympus' })).toThrow(
      FusoHorarioInvalidoError,
    );
    expect(() => novaBarbearia({ nome: 'X', fusoHorario: 'UTC', codigoEntrada: 'ABC' })).toThrow(
      CodigoEntradaInvalidoError,
    );
  });
});
