// Prova que mudar o contrato da API quebra a compilação da web e do app:
// 1) altera o OpenAPI (renomeia `componentes` na resposta 200), regenera o cliente e exige typecheck dos dois FALHAR;
// 2) restaura o contrato real, regenera e exige typecheck dos dois PASSAR.
import { readFileSync, writeFileSync } from 'node:fs';
import { executarPnpm } from './pnpm.mjs';

const caminho = 'apps/api/openapi.json';
const original = readFileSync(caminho, 'utf8');
// Quem consome o cliente gerado e, por isso, precisa quebrar junto com o contrato.
const consumidores = ['@corteo/web', '@corteo/mobile'];
const typecheck = (pacote) => ['--filter', pacote, 'run', 'typecheck'];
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
  for (const pacote of consumidores) {
    const quebrado = executarPnpm(typecheck(pacote), { silencioso: true });
    if (quebrado.codigo === 0) {
      falhar(`o typecheck de ${pacote} passou com o contrato alterado`);
    } else {
      console.log(`OK: contrato alterado quebrou o typecheck de ${pacote} (esperado).`);
      console.log(
        quebrado.saida
          .split('\n')
          .filter((l) => l.includes('error TS'))
          .slice(0, 3)
          .join('\n'),
      );
    }
  }
} finally {
  writeFileSync(caminho, original);
  executarPnpm(gerarCliente, { silencioso: true });
}

for (const pacote of consumidores) {
  const restaurado = executarPnpm(typecheck(pacote), { silencioso: true });
  if (restaurado.codigo !== 0) {
    falhar(`o typecheck de ${pacote} falhou com o contrato restaurado`);
    console.error(restaurado.saida);
  } else if (process.exitCode !== 1) {
    console.log(`OK: contrato restaurado, typecheck de ${pacote} passa.`);
  }
}
