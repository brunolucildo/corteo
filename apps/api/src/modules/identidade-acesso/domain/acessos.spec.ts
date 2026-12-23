import { describe, expect, it } from 'vitest';
import { decidirAlteracao, type EstadoVinculo, type MudancaAcesso } from './acessos.js';

// Identificadores FICTÍCIOS.
const admin = (id: string, ativo = true): EstadoVinculo => ({ id, papel: 'administrador', ativo });
const cliente = (id: string, ativo = true): EstadoVinculo => ({ id, papel: 'cliente', ativo });

const decidir = (vinculos: EstadoVinculo[], alvoId: string, mudanca: MudancaAcesso, atorId = 'a') =>
  decidirAlteracao(vinculos, atorId, alvoId, mudanca);

describe('alteração de acesso', () => {
  it.each<[string, MudancaAcesso]>([
    ['desativar', { ativo: false }],
    ['rebaixar', { papel: 'barbeiro' }],
    ['rebaixar e desativar', { papel: 'cliente', ativo: false }],
  ])('o único administrador não pode se %s (R8)', (_nome, mudanca) => {
    expect(decidir([admin('a')], 'a', mudanca)).toEqual({ tipo: 'ultimo_administrador' });
  });

  it('administrador inativo não conta como outro administrador', () => {
    expect(decidir([admin('a'), admin('b', false)], 'a', { ativo: false })).toEqual({
      tipo: 'ultimo_administrador',
    });
  });

  it('com outro administrador ativo, pode alterar a si mesmo', () => {
    expect(decidir([admin('a'), admin('b')], 'a', { papel: 'barbeiro' })).toEqual({
      tipo: 'alterar',
      anterior: admin('a'),
      novo: { id: 'a', papel: 'barbeiro', ativo: true },
    });
  });

  it('altera outro vínculo mesmo sendo o único administrador', () => {
    expect(decidir([admin('a'), cliente('c')], 'c', { ativo: false })).toEqual({
      tipo: 'alterar',
      anterior: cliente('c'),
      novo: cliente('c', false),
    });
  });

  it.each<[string, MudancaAcesso]>([
    ['mesmo estado', { ativo: true }],
    ['mesmo papel e estado', { papel: 'administrador', ativo: true }],
    ['sem campos', {}],
  ])('%s não é mudança, nem para o último administrador', (_nome, mudanca) => {
    expect(decidir([admin('a')], 'a', mudanca)).toEqual({ tipo: 'sem_mudanca' });
  });

  it('alvo que não está entre os vínculos da barbearia é inexistente', () => {
    expect(decidir([admin('a')], 'x', { ativo: false })).toEqual({ tipo: 'alvo_inexistente' });
  });

  it.each([
    ['desativado nesse meio-tempo', [admin('a', false), admin('b'), cliente('c')]],
    ['rebaixado nesse meio-tempo', [cliente('a'), admin('b'), cliente('c')]],
    ['ausente da leitura travada', [admin('b'), cliente('c')]],
  ])('ator %s não altera nada', (_nome, vinculos) => {
    expect(decidir(vinculos, 'c', { ativo: false })).toEqual({ tipo: 'ator_sem_permissao' });
  });
});
