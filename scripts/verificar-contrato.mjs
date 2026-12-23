// Prova que mudar o contrato da API quebra a compilação da web:
// 1) altera o OpenAPI (renomeia `componentes` na resposta 200), regenera o cliente e exige typecheck da web FALHAR;
// 2) restaura o contrato real, regenera e exige typecheck da web PASSAR.
import { readFileSync, writeFileSync } from 'node:fs';
import { executarPnpm } from './pnpm.mjs';

const caminho = 'apps/api/openapi.json';
const original = readFileSync(caminho, 'utf8');
const typecheckWeb = ['--filter', '@corteo/web', 'run', 'typecheck'];
const gerarCliente = ['--filter', '@corteo/cliente-api', 'run', 'gerar'];

function falhar(mensagem) {
  console.error(`FALHA: ${mensagem}`);
  process.exitCode = 1;
}

try {
  const alterado = original.replaceAll('"componentes"', '"componentesRenomeados"');
  if (alterado === original)
    throw new Error('contrato sem "componentes": a verificação ficou obsoleta');
  writeFileSync(caminho, alterado);
  executarPnpm(gerarCliente, { silencioso: true });
  const quebrado = executarPnpm(typecheckWeb, { silencioso: true });
  if (quebrado.codigo === 0) {
    falhar('o typecheck da web passou com o contrato alterado');
  } else {
    console.log('OK: contrato alterado quebrou o typecheck da web (esperado).');
    console.log(
      quebrado.saida
        .split('\n')
        .filter((l) => l.includes('error TS'))
        .slice(0, 3)
        .join('\n'),
    );
  }
} finally {
  writeFileSync(caminho, original);
  executarPnpm(gerarCliente, { silencioso: true });
}

const restaurado = executarPnpm(typecheckWeb, { silencioso: true });
if (restaurado.codigo !== 0) {
  falhar('o typecheck da web falhou com o contrato restaurado');
  console.error(restaurado.saida);
} else if (process.exitCode !== 1) {
  console.log('OK: contrato restaurado, typecheck da web passa.');
}
