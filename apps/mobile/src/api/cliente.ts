import { criarClienteApi, type ClienteApi } from '@corteo/cliente-api';
import { Platform } from 'react-native';
import { cofre } from './cofre';
import { enderecoApi } from './endereco';

export function criarClienteMobile(): ClienteApi {
  return criarClienteApi(enderecoApi(), {
    modo: 'corpo',
    armazenamento: cofre,
    // Sem isto, a lista de sessões da conta mostraria "Dispositivo desconhecido".
    cabecalhos: { 'User-Agent': Platform.OS === 'ios' ? 'Corteo (iOS)' : 'Corteo (Android)' },
  });
}
