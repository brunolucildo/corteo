// Script `prepare`: instala os hooks do Husky só quando há repositório Git e fora do CI.
// Nunca falha a instalação (CI, imagem sem .git, dependência de produção ausente).
import { existsSync } from 'node:fs';

if (process.env['CI'] || !existsSync('.git')) process.exit(0);

try {
  const { default: husky } = await import('husky');
  const saida = husky();
  if (saida) console.log(saida);
} catch {
  console.warn('Husky não instalado (ignorado).');
}
