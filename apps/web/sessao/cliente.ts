import { criarClienteApi } from '@corteo/cliente-api';

const URL_API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

/**
 * Instância única no navegador: guarda o token de acesso só em memória e compartilha a renovação
 * entre todos os componentes (e, via `navigator.locks`, entre abas).
 */
export const cliente = criarClienteApi(URL_API);
