import { describe, expect, it } from 'vitest';
import { sanearNomeDeConta } from './nome-de-conta.js';

// Nomes FICTÍCIOS.
describe('sanearNomeDeConta', () => {
  it.each([
    ['Ana\tSilva', 'Ana Silva'],
    ['  Ana \r\n\u0001\u007f\u0085 Silva\u00a0', 'Ana Silva'],
    ['Jose\u0301\t da   Silva ', 'Jos\u00e9 da Silva'],
  ])('%j: espaços e controles viram um espaço', (entrada, esperado) => {
    expect(sanearNomeDeConta(entrada)).toBe(esperado);
  });

  it('corta em 120 caracteres sem partir um par substituto nem deixar espaço no fim', () => {
    expect(sanearNomeDeConta('x'.repeat(121))).toBe('x'.repeat(120));
    expect(sanearNomeDeConta(`${'x'.repeat(119)}\ty`)).toBe('x'.repeat(119));
    expect(sanearNomeDeConta('😀'.repeat(121))).toBe('😀'.repeat(120));
  });

  it.each(['', '\t', ' \u0001\n '])('%j não sobra nome', (entrada) => {
    expect(sanearNomeDeConta(entrada)).toBeUndefined();
  });
});
