import { Platform } from 'react-native';

/** Endereço da API. `10.0.2.2` é como o emulador Android enxerga a máquina hospedeira. */
export function enderecoApi(
  configurado: string | undefined = process.env.EXPO_PUBLIC_API_URL,
  desenvolvimento: boolean = __DEV__,
): string {
  if (configurado) return configurado;
  if (!desenvolvimento) {
    throw new Error('EXPO_PUBLIC_API_URL não definida: o app não sabe onde está a API.');
  }
  return Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
}
