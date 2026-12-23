import { describe, expect, it } from 'vitest';
import { RelogioFixo } from '../../../../test/relogio-fixo.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import { GarantirVinculoBarbeiro } from './garantir-vinculo-barbeiro.js';
import {
  VinculoDoBarbeiro,
  type MudancaEstadoVinculo,
  type NovoVinculoBarbeiro,
  type VinculoTravado,
} from './portas.js';

// Identificadores FICTÍCIOS. Dublê em memória: confere a decisão e as escritas, sem banco.
const TX = {} as TransacaoBanco;
const ATOR = 'conta-ator';
const CONTA = 'conta-alvo';
const BARBEARIA = 'barbearia';

class VinculosFalsos extends VinculoDoBarbeiro {
  criados: NovoVinculoBarbeiro[] = [];
  mudancas: MudancaEstadoVinculo[] = [];

  /** `conflito`: o insert não criou (outra transação já vinculou a conta). */
  constructor(
    private readonly travados: VinculoTravado[],
    private readonly conflito = false,
  ) {
    super();
  }

  async travar(): Promise<VinculoTravado[]> {
    return this.travados;
  }

  async criar(_tx: TransacaoBanco, novo: NovoVinculoBarbeiro) {
    this.criados.push(novo);
    return this.conflito ? undefined : { id: 'novo' };
  }

  async definirAtivo(_tx: TransacaoBanco, mudanca: MudancaEstadoVinculo): Promise<void> {
    this.mudancas.push(mudanca);
  }
}

const adminAtivo = (): VinculoTravado => ({
  id: 'v-ator',
  contaId: ATOR,
  papel: 'administrador',
  ativo: true,
});
const alvo = (papel: Papel, ativo: boolean): VinculoTravado => ({
  id: 'v-alvo',
  contaId: CONTA,
  papel,
  ativo,
});
const pedido = { contaId: CONTA, barbeariaId: BARBEARIA, atorContaId: ATOR };

function caso(vinculos: VinculosFalsos): GarantirVinculoBarbeiro {
  return new GarantirVinculoBarbeiro(vinculos, new RelogioFixo());
}

describe('GarantirVinculoBarbeiro (decisão e escritas, sem banco)', () => {
  it('ator que não é administrador ativo: ator_sem_permissao, nada é escrito', async () => {
    const vinculos = new VinculosFalsos([{ ...adminAtivo(), papel: 'barbeiro' }]);
    await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('ator_sem_permissao');
    expect(vinculos.criados).toHaveLength(0);
    expect(vinculos.mudancas).toHaveLength(0);
  });

  it('administrador inativo também não autoriza', async () => {
    const vinculos = new VinculosFalsos([{ ...adminAtivo(), ativo: false }]);
    await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('ator_sem_permissao');
    expect(vinculos.criados).toHaveLength(0);
  });

  it('conta sem vínculo: cria barbeiro ativo com o ator da operação', async () => {
    const vinculos = new VinculosFalsos([adminAtivo()]);
    await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('garantido');
    expect(vinculos.criados).toEqual([
      expect.objectContaining({ contaId: CONTA, barbeariaId: BARBEARIA, atorContaId: ATOR }),
    ]);
    expect(vinculos.mudancas).toHaveLength(0);
  });

  it('conta com cliente ou administrador: papel_incompativel, sem escrita (em qualquer estado)', async () => {
    for (const [papel, ativo] of [
      ['cliente', true],
      ['cliente', false],
      ['administrador', true],
      ['administrador', false],
    ] as const) {
      const vinculos = new VinculosFalsos([adminAtivo(), alvo(papel, ativo)]);
      await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('papel_incompativel');
      expect(vinculos.criados).toHaveLength(0);
      expect(vinculos.mudancas).toHaveLength(0);
    }
  });

  it('barbeiro ativo: garantido sem reativar nem escrever', async () => {
    const vinculos = new VinculosFalsos([adminAtivo(), alvo('barbeiro', true)]);
    await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('garantido');
    expect(vinculos.criados).toHaveLength(0);
    expect(vinculos.mudancas).toHaveLength(0);
  });

  it('barbeiro inativo: reativa e devolve garantido', async () => {
    const vinculos = new VinculosFalsos([adminAtivo(), alvo('barbeiro', false)]);
    await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('garantido');
    expect(vinculos.criados).toHaveLength(0);
    expect(vinculos.mudancas).toEqual([
      expect.objectContaining({ vinculoId: 'v-alvo', ativo: true, atorContaId: ATOR }),
    ]);
  });

  it('corrida: o insert não criou (conflito) devolve ja_vinculada', async () => {
    const vinculos = new VinculosFalsos([adminAtivo()], true);
    await expect(caso(vinculos).executar(TX, pedido)).resolves.toBe('ja_vinculada');
  });
});
