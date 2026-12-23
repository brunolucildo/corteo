import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Variáveis do .env local (DATABASE_URL do compose); no CI vêm do ambiente.
if (existsSync('.env')) process.loadEnvFile('.env');

import {
  DIRETORIO_CAPTURA_EMAIL,
  ORIGEM_WEB,
  PORTA_API,
  PORTA_API_BANCO_FORA,
  PORTA_WEB,
} from './e2e/portas';

// Banco fictício inalcançável (porta 1): a API sobe, mas a consulta de saúde falha.
const URL_BANCO_FORA = 'postgresql://usuario:senha@127.0.0.1:1/corteo';

const comando = 'node apps/api/dist/main.js';

// Segredos FICTÍCIOS só do E2E (a API recusa subir sem eles); nunca os do .env local.
const SEGREDOS_E2E = {
  JWT_SEGREDO: 'e2e-jwt-segredo-ficticio-nao-secreto-0123456789abcdef',
  LIMITE_SEGREDO: 'e2e-limite-segredo-ficticio-nao-secreto-0123456789abcdef',
};

// E-mail do E2E: captura em arquivo (nada é enviado); a API e os testes usam o MESMO diretório.
const EMAIL_E2E = {
  EMAIL_ADAPTADOR: 'captura',
  EMAIL_CAPTURA_DIR: DIRETORIO_CAPTURA_EMAIL,
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: ORIGEM_WEB, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Pré-requisito: `pnpm db:up` e builds feitos por `pnpm test:e2e` (scripts/executar-e2e.mjs).
  webServer: [
    {
      command: comando,
      port: PORTA_API,
      reuseExistingServer: false,
      env: {
        ...SEGREDOS_E2E,
        ...EMAIL_E2E,
        PORT: String(PORTA_API),
        // Um salto confiável: o E2E escolhe a origem do limite de tentativas por `X-Forwarded-For`.
        TRUST_PROXY: '1',
        WEB_ORIGEM: ORIGEM_WEB,
        DATABASE_URL: process.env['DATABASE_URL'] ?? '',
      },
    },
    {
      command: comando,
      port: PORTA_API_BANCO_FORA,
      reuseExistingServer: false,
      env: {
        ...SEGREDOS_E2E,
        ...EMAIL_E2E,
        PORT: String(PORTA_API_BANCO_FORA),
        TRUST_PROXY: '1',
        WEB_ORIGEM: ORIGEM_WEB,
        DATABASE_URL: URL_BANCO_FORA,
      },
    },
    {
      command: `node apps/web/node_modules/next/dist/bin/next start apps/web -p ${PORTA_WEB} -H 127.0.0.1`,
      port: PORTA_WEB,
      reuseExistingServer: false,
    },
  ],
});
