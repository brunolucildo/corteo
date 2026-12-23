import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/next-env.d.ts',
      'packages/cliente-api/src/gerado/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/node_modules/**',
      '**/coverage/**',
      '.claude/**',
      '**/.expo/**',
      '**/expo-env.d.ts',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}', 'packages/cliente-api/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // R10: o app não escreve nada em log (dados pessoais, senha e tokens).
    files: ['apps/mobile/app/**/*.{ts,tsx}', 'apps/mobile/src/**/*.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
  {
    // Babel, Metro e Jest carregam estes arquivos como CommonJS.
    files: ['apps/mobile/*.config.js', 'apps/mobile/__tests__/estilo.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
