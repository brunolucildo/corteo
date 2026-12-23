// Prepara (gera cliente, builda API e web) e roda o Playwright. Pré-requisito: `pnpm db:up`.
// A URL da API é embutida no build da web (NEXT_PUBLIC_API_URL), por isso o build acontece aqui.
import { executarPnpm } from './pnpm.mjs';

const ORIGEM_API_E2E = 'http://127.0.0.1:3100';
const env = { ...process.env, NEXT_PUBLIC_API_URL: ORIGEM_API_E2E };

const etapas = [
  ['cliente:gerar'],
  ['--filter', '@corteo/api', 'run', 'build'],
  ['--filter', '@corteo/web', 'run', 'build'],
  ['exec', 'playwright', 'test', ...process.argv.slice(2)],
];

for (const etapa of etapas) {
  const { codigo } = executarPnpm(etapa, { env });
  if (codigo !== 0) process.exit(codigo);
}
