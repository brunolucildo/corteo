import { describe, expect, it } from '@jest/globals';
import { cores } from '../src/tema/tokens';

/** Luminância relativa e razão de contraste da WCAG 2.x. */
function luminancia(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const canal = parseInt(hex.slice(i, i + 2), 16) / 255;
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [maior = 0, menor = 0] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
}

const PARES = [
  ['texto', 'fundo'],
  ['texto', 'superficie'],
  ['suave', 'fundo'],
  ['erro', 'fundo'],
  ['erro', 'superficie'],
  ['acento', 'fundo'],
  ['acento-texto', 'acento'],
] as const;

describe.each(['claro', 'escuro'] as const)('contraste no tema %s', (tema) => {
  it.each(PARES)('%s sobre %s atinge 4,5:1', (frente, fundo) => {
    expect(contraste(cores[tema][frente], cores[tema][fundo])).toBeGreaterThanOrEqual(4.5);
  });
});
