import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { DesativarVinculoBarbeiro } from './desativar-vinculo-barbeiro.js';
import {
  VinculoDoBarbeiro,
  type MudancaEstadoVinculo,
  type NovoVinculoBarbeiro,
  type VinculoTravado,
} from './portas.js';

// Identificadores FICTÍCIOS. Dublê em memória: confere quando há desativação e quando não há.
const TX = {} as TransacaoBanco;
const ATOR = 'conta-ator';
const CONTA = 'conta-alvo';
const BARBEARIA = 'barbearia';

class VinculosFalsos extends VinculoDoBarbeiro {
  mudancas: MudancaEstadoVinculo[] = [];

  constructor(private readonly travados: VinculoTravado[]) {
    super();
  }

  async travar(): Promise<VinculoTravado[]> {
    return this.travados;
  }

  async criar(_tx: TransacaoBanco, _novo: NovoVinculoBarbeiro) {
    return undefined;
  }

  async definirAtivo(_tx: TransacaoBanco, mudanca: MudancaEstadoVinculo): Promise<void> {
    this.mudancas.push(mudanca);
  }
}

const ator: VinculoTravado = { id: 'v-ator', contaId: ATOR, papel: 'administrador', ativo: true };
const alvo = (papel: Papel, ativo: boolean): VinculoTravado => ({
  id: 'v-alvo',
  contaId: CONTA,
  papel,
  ativo,
});
const pedido = { contaId: CONTA, barbeariaId: BARBEARIA, atorContaId: ATOR };

describe('DesativarVinculoBarbeiro (decisão e escritas, sem banco)', () => {
  it('ator sem permissão: ator_sem_permissao e nada é escrito', async () => {
    const vinculos = new VinculosFalsos([{ ...ator, ativo: false }, alvo('barbeiro', true)]);
    const caso = new DesativarVinculoBarbeiro(vinculos, new RelogioFixo());
    await expect(caso.executar(TX, pedido)).resolves.toBe('ator_sem_permissao');
    expect(vinculos.mudancas).toHaveLength(0);
  });

  it('barbeiro ativo: desativa com o ator da operação', async () => {
    const vinculos = new VinculosFalsos([ator, alvo('barbeiro', true)]);
    const caso = new DesativarVinculoBarbeiro(vinculos, new RelogioFixo());
    await expect(caso.executar(TX, pedido)).resolves.toBe('concluido');
    expect(vinculos.mudancas).toEqual([
      expect.objectContaining({ vinculoId: 'v-alvo', ativo: false, atorContaId: ATOR }),
    ]);
  });

  it('quem já está inativo ou trocou de papel não é tocado (concluido)', async () => {
    for (const estado of [
      alvo('barbeiro', false),
      alvo('cliente', true),
      alvo('administrador', true),
    ]) {
      const vinculos = new VinculosFalsos([ator, estado]);
      const caso = new DesativarVinculoBarbeiro(vinculos, new RelogioFixo());
      await expect(caso.executar(TX, pedido)).resolves.toBe('concluido');
      expect(vinculos.mudancas).toHaveLength(0);
    }
  });

  it('conta sem vínculo: concluido sem escrita', async () => {
    const vinculos = new VinculosFalsos([ator]);
    const caso = new DesativarVinculoBarbeiro(vinculos, new RelogioFixo());
    await expect(caso.executar(TX, pedido)).resolves.toBe('concluido');
    expect(vinculos.mudancas).toHaveLength(0);
  });
});
