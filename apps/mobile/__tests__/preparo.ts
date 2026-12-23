// Cofre em memória no lugar do armazenamento seguro da plataforma.
import { jest } from '@jest/globals';

jest.mock('expo-secure-store', () => {
  const { guardado, cofreFalho } = jest.requireActual('./apoio') as typeof import('./apoio');
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: async (chave: string) => {
      if (cofreFalho.ler) throw new Error('cofre indisponível');
      return guardado.get(chave) ?? null;
    },
    setItemAsync: async (chave: string, valor: string) => {
      guardado.set(chave, valor);
    },
    deleteItemAsync: async (chave: string) => {
      if (cofreFalho.apagar) throw new Error('cofre indisponível');
      guardado.delete(chave);
    },
  };
});
