import type { Papel } from './papel.js';

/** Vínculo ativo da conta na barbearia informada pela requisição. */
export interface VinculoResolvido {
  vinculoId: string;
  barbeariaId: string;
  papel: Papel;
}

/**
 * Porta da `GuardaBarbearia`. Devolve `undefined` quando a conta não tem vínculo ativo, quando a
 * barbearia não existe ou está inativa, sem dizer qual dos casos.
 */
export abstract class ResolvedorVinculo {
  abstract resolver(contaId: string, barbeariaId: string): Promise<VinculoResolvido | undefined>;
}
