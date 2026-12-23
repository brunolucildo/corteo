import { describe, expect, it } from 'vitest';
import { RequisicaoInvalidaException } from '../../../shared/requisicao-invalida.js';
import { lerConsultaDeAgendamentos } from './consulta-agendamentos.js';

const ID = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';

function campos(consulta: Record<string, unknown>): string[] {
  try {
    lerConsultaDeAgendamentos(consulta);
  } catch (erro) {
    expect(erro).toBeInstanceOf(RequisicaoInvalidaException);
    return (erro as RequisicaoInvalidaException).erros.map((e) => e.campo);
  }
  throw new Error('esperava erro');
}

describe('lerConsultaDeAgendamentos', () => {
  it('sem filtros: primeira página, por início', () => {
    expect(lerConsultaDeAgendamentos({})).toEqual({
      pagina: 1,
      tamanho: 20,
      direcao: 'asc',
    });
  });

  it('lê todos os filtros, com status por vírgula', () => {
    expect(
      lerConsultaDeAgendamentos({
        de: '2027-01-11',
        ate: '2027-01-12',
        profissionalId: ID,
        clienteId: ID,
        servicoId: ID,
        status: 'agendado,confirmado,agendado',
        ordenar: '-inicio',
        pagina: '2',
        tamanho: '5',
      }),
    ).toEqual({
      de: '2027-01-11',
      ate: '2027-01-12',
      profissionalId: ID.toLowerCase(),
      clienteId: ID.toLowerCase(),
      servicoId: ID.toLowerCase(),
      status: ['agendado', 'confirmado'],
      direcao: 'desc',
      pagina: 2,
      tamanho: 5,
    });
  });

  it.each([
    ['de', { de: '2027-02-30' }],
    ['de', { de: '11/01/2027' }],
    ['ate', { ate: ['2027-01-11', '2027-01-12'] }],
    ['profissionalId', { profissionalId: 'x' }],
    ['clienteId', { clienteId: '' }],
    ['servicoId', { servicoId: ['a', 'b'] }],
    ['status', { status: 'agendado,outro' }],
    ['status', { status: '' }],
    ['status', { status: ['agendado', 'cancelado'] }],
    ['ordenar', { ordenar: 'fim' }],
    ['pagina', { pagina: '0' }],
  ])('recusa %s inválido', (campo, consulta) => {
    expect(campos(consulta)).toEqual([campo]);
  });
});
