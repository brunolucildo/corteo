import { describe, expect, it } from 'vitest';
import { rotuloAgente } from './agente.js';

describe('rotuloAgente', () => {
  it('reduz o User-Agent a um rótulo grosso', () => {
    expect(
      rotuloAgente(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ),
    ).toBe('Chrome em Windows');
    expect(rotuloAgente('Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36 Edg/120.0')).toBe(
      'Edge em Windows',
    );
    expect(rotuloAgente('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1')).toBe(
      'Safari em iOS',
    );
  });

  it('cai num rótulo genérico e nunca devolve o texto bruto', () => {
    expect(rotuloAgente(undefined)).toBe('Dispositivo desconhecido');
    expect(rotuloAgente('cliente-fictício/9.9.9 id=abc123')).toBe('Dispositivo desconhecido');
    expect(rotuloAgente('x'.repeat(5000))).toBe('Dispositivo desconhecido');
  });
});
