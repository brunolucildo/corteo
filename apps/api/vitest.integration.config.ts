import { defineConfig } from 'vitest/config';
import { pluginSwc } from './vitest.swc.js';

// Testes que exigem Docker (PostgreSQL em contêiner próprio). Rodam só em `pnpm test:integration`.
export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['src/**/*.integration.spec.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
  plugins: [pluginSwc],
});
