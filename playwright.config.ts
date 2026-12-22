import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Variáveis do .env local (DATABASE_URL do compose); no CI vêm do ambiente.
if (existsSync('.env')) process.loadEnvFile('.env');

import { ORIGEM_WEB, PORTA_API, PORTA_API_BANCO_FORA, PORTA_WEB } from './e2e/portas';

// Banco fictício inalcançável (porta 1): a API sobe, mas a consulta de saúde falha.
const URL_BANCO_FORA = 'postgresql://usuario:senha@127.0.0.1:1/corteo';

const comando = 'node apps/api/dist/main.js';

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
        PORT: String(PORTA_API),
        WEB_ORIGEM: ORIGEM_WEB,
        DATABASE_URL: process.env['DATABASE_URL'] ?? '',
      },
    },
    {
      command: comando,
      port: PORTA_API_BANCO_FORA,
      reuseExistingServer: false,
      env: {
        PORT: String(PORTA_API_BANCO_FORA),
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
