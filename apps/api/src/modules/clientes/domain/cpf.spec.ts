import { describe, expect, it } from 'vitest';
import { gerarCpf, pontuarCpf } from '../../../../test/cpf-ficticio.js';
import { mascararCpf, normalizarCpf } from './cpf.js';

// CPFs GERADOS: nenhum é de pessoa real conhecida.
describe('normalizarCpf', () => {
  it('aceita com ou sem pontuação e devolve 11 dígitos', () => {
    for (let i = 0; i < 200; i += 1) {
      const cpf = gerarCpf();
      expect(normalizarCpf(cpf)).toBe(cpf);
      expect(normalizarCpf(` ${pontuarCpf(cpf)} `)).toBe(cpf);
    }
  });

  it('recusa dígito verificador errado, nas duas posições', () => {
    const cpf = gerarCpf();
    for (const posicao of [9, 10]) {
      const trocado = (Number(cpf[posicao]) + 1) % 10;
      const errado = `${cpf.slice(0, posicao)}${trocado}${cpf.slice(posicao + 1)}`;
      expect(normalizarCpf(errado)).toBeUndefined();
    }
  });

  it.each(['0', '1', '9'])('recusa a sequência repetida de %s', (n) => {
    expect(normalizarCpf(n.repeat(11))).toBeUndefined();
  });

  it('recusa tamanho errado, letras, outra pontuação e o que não é texto', () => {
    const cpf = gerarCpf();
    const ruins = [cpf.slice(1), `${cpf}0`, `a${cpf.slice(1)}`, cpf.replace(/(.{3})/, '$1 '), ''];
    for (const ruim of [...ruins, Number(cpf), null, undefined]) {
      expect(normalizarCpf(ruim)).toBeUndefined();
    }
  });
});

describe('mascararCpf', () => {
  it('mostra só os dois últimos dígitos', () => {
    const cpf = gerarCpf();
    expect(mascararCpf(cpf)).toBe(`***.***.***-${cpf.slice(9)}`);
  });
});
