import { describe, expect, it } from 'vitest';
import { normalizarDescricao, normalizarNome } from './texto.js';

describe('nome do catálogo', () => {
  it('normaliza para NFC, apara e colapsa espaços', () => {
    expect(normalizarNome('  Corte   infantil ')).toBe('Corte infantil');
    expect(normalizarNome('Sola\u0301rio')).toBe('Sol\u00e1rio');
  });

  it('recusa vazio, não texto, grande demais e controles (inclusive NUL)', () => {
    for (const valor of ['   ', 1, undefined, 'a'.repeat(121), 'a\tb', 'a\nb', 'a\u0000b']) {
      expect(normalizarNome(valor)).toBeUndefined();
    }
    expect(normalizarNome('a'.repeat(120))).toHaveLength(120);
  });
});

describe('descrição do serviço', () => {
  it('vazia ou ausente vira null e aceita quebra de linha', () => {
    for (const valor of [undefined, null, '  ']) expect(normalizarDescricao(valor)).toBeNull();
    expect(normalizarDescricao('um\r\ndois')).toBe('um\ndois');
  });

  it('recusa não texto, mais de 500 e outros controles', () => {
    for (const valor of [1, 'a'.repeat(501), 'a\u0000b', 'a\tb']) {
      expect(normalizarDescricao(valor)).toBeUndefined();
    }
  });
});
