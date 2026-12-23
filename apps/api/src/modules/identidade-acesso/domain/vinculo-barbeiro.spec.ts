import { describe, expect, it } from 'vitest';
import { decidirVinculoBarbeiro, ehAdministradorAtivo } from './vinculo-barbeiro.js';

const vinculo = (papel: 'cliente' | 'barbeiro' | 'administrador', ativo: boolean) => ({
  id: 'v',
  papel,
  ativo,
});

describe('vínculo de quem passa a ser barbeiro', () => {
  it('cria, reativa ou mantém o vínculo de barbeiro', () => {
    expect(decidirVinculoBarbeiro(undefined)).toBe('criar');
    expect(decidirVinculoBarbeiro(vinculo('barbeiro', false))).toBe('reativar');
    expect(decidirVinculoBarbeiro(vinculo('barbeiro', true))).toBe('manter');
  });

  it('não muda o papel de cliente nem de administrador, ativos ou não', () => {
    for (const papel of ['cliente', 'administrador'] as const) {
      for (const ativo of [true, false]) {
        expect(decidirVinculoBarbeiro(vinculo(papel, ativo))).toBe('papel_incompativel');
      }
    }
  });

  it('só administrador ativo pode pedir', () => {
    expect(ehAdministradorAtivo(vinculo('administrador', true))).toBe(true);
    expect(ehAdministradorAtivo(vinculo('administrador', false))).toBe(false);
    expect(ehAdministradorAtivo(vinculo('barbeiro', true))).toBe(false);
    expect(ehAdministradorAtivo(undefined)).toBe(false);
  });
});
