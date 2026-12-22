// Unitário + integração + E2E em sequência; para na primeira falha. Pré-requisito: `pnpm db:up`.
import { executarPnpm } from './pnpm.mjs';

for (const script of ['test', 'test:integration', 'test:e2e']) {
  const { codigo } = executarPnpm(['run', script]);
  if (codigo !== 0) process.exit(codigo);
}
