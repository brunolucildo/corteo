// Executa um script em todos os workspaces usando o mesmo pnpm que iniciou este processo.
// Evita chamar `pnpm` aninhado pelo shell, que falha no Windows com pnpm instalado globalmente via npm.
import { spawnSync } from 'node:child_process';

const script = process.argv[2];
if (!script) {
  console.error('Uso: node scripts/executar-em-workspaces.mjs <script>');
  process.exit(2);
}

const executavel = process.env.npm_execpath;
if (!executavel) {
  console.error('Execute este script por meio do pnpm (pnpm <script>).');
  process.exit(2);
}

const ehJs = /\.(c|m)?js$/.test(executavel);
const comando = ehJs ? process.execPath : executavel;
const argumentos = [...(ehJs ? [executavel] : []), '-r', '--if-present', 'run', script];

const resultado = spawnSync(comando, argumentos, { stdio: 'inherit' });
process.exit(resultado.status ?? 1);
