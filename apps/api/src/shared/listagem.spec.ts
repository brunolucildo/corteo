import { describe, expect, it } from 'vitest';
import { lerFiltroId, lerListagem } from './listagem.js';
import { RequisicaoInvalidaException } from './requisicao-invalida.js';

const CAMPOS = ['nome', 'precoCentavos'] as const;

function camposRecusados(consulta: Record<string, unknown>): string[] {
  try {
    lerListagem(consulta, CAMPOS);
  } catch (erro) {
    if (erro instanceof RequisicaoInvalidaException) return erro.erros.map((e) => e.campo);
    throw erro;
  }
  return [];
}

describe('lerListagem', () => {
  it('usa os padrões: ativos, primeiro campo ascendente, sem busca', () => {
    expect(lerListagem({}, CAMPOS)).toEqual({
      pagina: 1,
      tamanho: 20,
      estado: 'ativos',
      ordenacao: { campo: 'nome', direcao: 'asc' },
    });
  });

  it('normaliza a busca, aceita ordem inversa e mantém % e _ literais', () => {
    expect(
      lerListagem({ busca: '  50%  _a ', estado: 'todos', ordenar: '-precoCentavos' }, CAMPOS),
    ).toMatchObject({
      busca: '50% _a',
      estado: 'todos',
      ordenacao: { campo: 'precoCentavos', direcao: 'desc' },
    });
    expect(lerListagem({ busca: '   ' }, CAMPOS)).not.toHaveProperty('busca');
  });

  it('recusa valores inválidos, repetidos ou com NUL, todos de uma vez', () => {
    expect(
      camposRecusados({ tamanho: '101', busca: 'a\u0000', estado: 'x', ordenar: 'tenantId' }),
    ).toEqual(['tamanho', 'busca', 'estado', 'ordenar']);
    expect(camposRecusados({ busca: ['a', 'b'] })).toEqual(['busca']);
    expect(camposRecusados({ busca: 'a'.repeat(121) })).toEqual(['busca']);
  });

  it('valida o filtro por identificador', () => {
    expect(lerFiltroId({}, 'categoriaId')).toBeUndefined();
    expect(() => lerFiltroId({ categoriaId: 'x' }, 'categoriaId')).toThrow(
      RequisicaoInvalidaException,
    );
  });
});
