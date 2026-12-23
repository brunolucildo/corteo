import { resolve } from 'node:path';

export const PORTA_API = 3100;
export const PORTA_API_BANCO_FORA = 3101;
/** Nada escuta aqui: representa "API fora". */
export const PORTA_API_FORA = 3102;
export const PORTA_WEB = 3200;
export const ORIGEM_WEB = `http://127.0.0.1:${PORTA_WEB}`;

/** Diretório da captura de e-mail (ignorado pelo Git): a API do E2E grava aqui e os testes leem. */
export const DIRETORIO_CAPTURA_EMAIL = resolve(process.cwd(), '.email-captura');
