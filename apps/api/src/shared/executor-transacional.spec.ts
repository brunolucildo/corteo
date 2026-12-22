import { describe, expectTypeOf, it } from 'vitest';
import type { TransacaoBanco } from './executor-transacional.js';

describe('TransacaoBanco (tipos)', () => {
  it('não expõe transaction() aninhado', () => {
    expectTypeOf<TransacaoBanco>().not.toHaveProperty('transaction');
    expectTypeOf<TransacaoBanco>().toHaveProperty('execute');
  });
});
