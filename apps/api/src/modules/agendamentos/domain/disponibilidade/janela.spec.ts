import { describe, expect, it } from 'vitest';
import { dentroDaJanelaDoCliente, inicioPermitido } from './janela.js';

const AGORA = new Date('2027-01-10T12:00:00.000Z');
const daquiA = (minutos: number): Date => new Date(AGORA.getTime() + minutos * 60_000);
const SETE_DIAS = 7 * 24 * 60;

describe('janela do cliente', () => {
  it('vai de 1 hora a 7 dias, limites inclusos', () => {
    expect(dentroDaJanelaDoCliente(daquiA(59), AGORA)).toBe(false);
    expect(dentroDaJanelaDoCliente(daquiA(60), AGORA)).toBe(true);
    expect(dentroDaJanelaDoCliente(daquiA(SETE_DIAS), AGORA)).toBe(true);
    expect(dentroDaJanelaDoCliente(daquiA(SETE_DIAS + 1), AGORA)).toBe(false);
  });

  it('não vale para o administrador nem o barbeiro, que só não voltam ao passado', () => {
    for (const papel of ['administrador', 'barbeiro'] as const) {
      expect(inicioPermitido(daquiA(1), AGORA, papel)).toBe(true);
      expect(inicioPermitido(daquiA(30 * 24 * 60), AGORA, papel)).toBe(true);
      expect(inicioPermitido(AGORA, AGORA, papel)).toBe(false);
    }
    expect(inicioPermitido(daquiA(30), AGORA, 'cliente')).toBe(false);
  });
});
