// Executa o pnpm que iniciou o processo, sem shell (ver executar-em-workspaces.mjs).
import { spawnSync } from 'node:child_process';

/** Roda `pnpm <argumentos>`; devolve o código de saída. Com `silencioso`, captura a saída. */
export function executarPnpm(argumentos, { silencioso = false, env = process.env } = {}) {
  const executavel = process.env.npm_execpath;
  if (!executavel) {
    console.error('Execute este script por meio do pnpm (pnpm <script>).');
    process.exit(2);
  }
  const ehJs = /\.(c|m)?js$/.test(executavel);
  const comando = ehJs ? process.execPath : executavel;
  const todos = [...(ehJs ? [executavel] : []), ...argumentos];
  const resultado = spawnSync(comando, todos, {
    stdio: silencioso ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env,
  });
  return {
    codigo: resultado.status ?? 1,
    saida: `${resultado.stdout ?? ''}${resultado.stderr ?? ''}`,
  };
}
