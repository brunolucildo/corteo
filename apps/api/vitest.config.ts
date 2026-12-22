import { defineConfig } from 'vitest/config';
import { pluginSwc } from './vitest.swc.js';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', 'src/**/*.integration.spec.ts'],
  },
  plugins: [pluginSwc],
});
