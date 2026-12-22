// Gera o OpenAPI (sem banco) e, a partir dele, o cliente tipado. Nada disso é versionado.
import { executarPnpm } from './pnpm.mjs';

for (const args of [
  ['--filter', '@corteo/api', 'run', 'openapi:gerar'],
  ['--filter', '@corteo/cliente-api', 'run', 'gerar'],
]) {
  const { codigo } = executarPnpm(args);
  if (codigo !== 0) process.exit(codigo);
}
