import { describe, expect, it } from 'vitest';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { Assinante, Destino } from './contrato.js';
import { podeReceber } from './filtro.js';

// Dados FICTÍCIOS.
const A = 'barbearia-a';
const B = 'barbearia-b';

const assinante = (papel: Papel, extra: Partial<Assinante> = {}): Assinante => ({
  barbeariaId: A,
  contaId: `conta-${papel}`,
  papel,
  ...extra,
});

const administrador = assinante('administrador');
const barbeiroDono = assinante('barbeiro', { profissionalId: 'p-1' });
const barbeiroAnterior = assinante('barbeiro', { profissionalId: 'p-0' });
const outroBarbeiro = assinante('barbeiro', { profissionalId: 'p-9' });
const barbeiroSemProfissional = assinante('barbeiro');
const clienteDono = assinante('cliente', { clienteId: 'c-1' });
const outroCliente = assinante('cliente', { clienteId: 'c-9' });
const clienteSemCadastro = assinante('cliente');

const agendamento: Destino = {
  tipo: 'agendamento',
  barbeariaId: A,
  profissionalIds: ['p-1', 'p-0'],
  clienteId: 'c-1',
};

describe('filtro do tempo real: papel × destino', () => {
  it.each([
    ['administrador', administrador, true],
    ['barbeiro dono', barbeiroDono, true],
    ['barbeiro anterior', barbeiroAnterior, true],
    ['outro barbeiro', outroBarbeiro, false],
    ['barbeiro sem profissional', barbeiroSemProfissional, false],
    ['cliente dono', clienteDono, true],
    ['outro cliente', outroCliente, false],
    ['cliente sem cadastro', clienteSemCadastro, false],
  ])('agendamento: %s', (_nome, quem, esperado) => {
    expect(podeReceber(quem, agendamento)).toBe(esperado);
  });

  it.each([administrador, barbeiroSemProfissional, outroCliente, clienteSemCadastro])(
    'aviso da barbearia chega a $papel',
    (quem) => {
      expect(podeReceber(quem, { tipo: 'barbearia', barbeariaId: A })).toBe(true);
    },
  );

  it('evento de conta só chega ao destinatário, nunca ao administrador por isso', () => {
    const destino: Destino = { tipo: 'conta', barbeariaId: A, contaId: 'conta-cliente' };
    expect(podeReceber(clienteDono, destino)).toBe(true);
    expect(podeReceber(administrador, destino)).toBe(false);
    expect(podeReceber(barbeiroDono, destino)).toBe(false);
  });

  it.each<Destino>([
    { ...agendamento, barbeariaId: B },
    { tipo: 'barbearia', barbeariaId: B },
    { tipo: 'conta', barbeariaId: B, contaId: 'conta-administrador' },
  ])('outra barbearia nunca recebe ($tipo)', (destino) => {
    expect(podeReceber(administrador, destino)).toBe(false);
    expect(podeReceber(barbeiroDono, destino)).toBe(false);
    expect(podeReceber(clienteDono, destino)).toBe(false);
  });

  it('nega destino desconhecido', () => {
    expect(podeReceber(administrador, { tipo: 'outro', barbeariaId: A } as never)).toBe(false);
  });
});
