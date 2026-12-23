import { describe, expect, it } from 'vitest';
import { lerPaginacao } from './paginacao.js';
import { RequisicaoInvalidaException } from './requisicao-invalida.js';

describe('paginação', () => {
  it('usa página 1 e tamanho 20 quando nada é informado', () => {
    expect(lerPaginacao({})).toEqual({ pagina: 1, tamanho: 20 });
  });

  it('aceita o tamanho máximo de 100', () => {
    expect(lerPaginacao({ pagina: '3', tamanho: '100' })).toEqual({ pagina: 3, tamanho: 100 });
  });

  it.each([
    { pagina: '0' },
    { pagina: '-1' },
    { pagina: '1.5' },
    { pagina: ['1', '2'] },
    { tamanho: '101' },
    { tamanho: 'abc' },
    { tamanho: '' },
  ])('recusa %o', (consulta) => {
    expect(() => lerPaginacao(consulta)).toThrow(RequisicaoInvalidaException);
  });
});
