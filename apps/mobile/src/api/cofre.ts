import type { ArmazenamentoRenovacao } from '@corteo/cliente-api';
import * as SecureStore from 'expo-secure-store';

const CHAVE = 'corteo.renovacao';
const OPCOES: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** Só o refresh é persistido, no armazenamento seguro da plataforma; o acesso fica em memória. */
export const cofre: ArmazenamentoRenovacao = {
  ler: () => SecureStore.getItemAsync(CHAVE, OPCOES),
  gravar: (token) => SecureStore.setItemAsync(CHAVE, token, OPCOES),
  apagar: () => SecureStore.deleteItemAsync(CHAVE, OPCOES),
};

const CHAVE_BARBEARIA = 'corteo.barbearia';

/**
 * Só o id da barbearia escolhida (nome e papel vêm sempre da API). Falha do cofre não impede o uso:
 * a escolha vale enquanto o app está aberto.
 */
export const preferenciaBarbearia = {
  ler: (): Promise<string | null> =>
    SecureStore.getItemAsync(CHAVE_BARBEARIA, OPCOES).catch(() => null),
  gravar: (id: string): Promise<void> =>
    SecureStore.setItemAsync(CHAVE_BARBEARIA, id, OPCOES).catch(() => undefined),
  apagar: (): Promise<void> =>
    SecureStore.deleteItemAsync(CHAVE_BARBEARIA, OPCOES).catch(() => undefined),
};
