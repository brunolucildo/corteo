import type { EstadoVinculo } from './acessos.js';

export type DecisaoVinculoBarbeiro = 'criar' | 'reativar' | 'manter' | 'papel_incompativel';

/**
 * O que fazer com o vínculo atual da conta que passa a ser barbeira (spec 0007): cliente e
 * administrador (em qualquer estado) não mudam de papel por aqui.
 */
export function decidirVinculoBarbeiro(atual: EstadoVinculo | undefined): DecisaoVinculoBarbeiro {
  if (!atual) return 'criar';
  if (atual.papel !== 'barbeiro') return 'papel_incompativel';
  return atual.ativo ? 'manter' : 'reativar';
}

export function ehAdministradorAtivo(vinculo: EstadoVinculo | undefined): boolean {
  return vinculo !== undefined && vinculo.ativo && vinculo.papel === 'administrador';
}
