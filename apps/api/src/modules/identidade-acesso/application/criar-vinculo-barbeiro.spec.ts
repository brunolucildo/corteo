import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { CriarVinculoBarbeiro } from './criar-vinculo-barbeiro.js';
import { VinculoJaExisteError } from './erros.js';

// Identificadores FICTÍCIOS. O dublê não usa a transação: só confere que ela é repassada.
const TX = {} as TransacaoBanco;
const PEDIDO = { contaId: 'conta', barbeariaId: 'barbearia', atorContaId: 'admin' };

describe('criar vínculo de barbeiro', () => {
  it('repassa a transação de quem chama e devolve o id do vínculo', async () => {
    const recebidas: TransacaoBanco[] = [];
    const caso = new CriarVinculoBarbeiro(
      {
        criar: async (tx) => {
          recebidas.push(tx);
          return { id: 'vinculo' };
        },
      },
      new RelogioFixo(),
    );

    await expect(caso.executar(TX, PEDIDO)).resolves.toEqual({ vinculoId: 'vinculo' });
    expect(recebidas[0]).toBe(TX);
  });

  it('conta que já tem vínculo é recusa tipada', async () => {
    const caso = new CriarVinculoBarbeiro({ criar: async () => undefined }, new RelogioFixo());

    await expect(caso.executar(TX, PEDIDO)).rejects.toBeInstanceOf(VinculoJaExisteError);
  });
});
