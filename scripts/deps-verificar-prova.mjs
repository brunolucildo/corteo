// Prova de que o dependency-cruiser realmente falha: como `modules/` ainda está vazio, cria um
// módulo fictício temporário com violações, confirma código ≠ 0 e remove tudo no `finally`.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { executarPnpm } from './pnpm.mjs';

const RAIZ = 'apps/api/src/modules/exemplo';
const OUTRO = 'apps/api/src/modules/exemplo-b';
const PROVA_CLI = 'apps/api/src/cli/prova-violacao-cli.ts';
const PROVA_API = 'apps/api/src/saude/prova-violacao-api.ts';

const violacoes = {
  [`${RAIZ}/domain/entidade.ts`]: [
    "import { Injectable } from '@nestjs/common';",
    "import { servico } from '../application/servico.js';",
    'export const entidade = [Injectable, servico];',
  ],
  [`${RAIZ}/application/servico.ts`]: [
    "import { repositorio } from '../infrastructure/repositorio.js';",
    'export const servico = repositorio;',
  ],
  [`${RAIZ}/infrastructure/repositorio.ts`]: [
    "import { controlador } from '../presentation/controlador.js';",
    'export const repositorio = controlador;',
  ],
  [`${RAIZ}/presentation/controlador.ts`]: [
    "import { repositorio } from '../infrastructure/repositorio.js';",
    "import { entidade } from '../domain/entidade.js';",
    'export const controlador = [repositorio, entidade];',
  ],
  [`${OUTRO}/application/caso-de-uso.ts`]: [
    "import { servico } from '../../exemplo/application/servico.js';",
    'export const casoDeUso = servico;',
  ],
};

const arquivosAvulsos = {
  [PROVA_CLI]: ['export const cli = 1;'],
  [PROVA_API]: [
    "import { cli } from '../cli/prova-violacao-cli.js';",
    "import { gerarCodigoEntrada } from '../nucleo/barbearia/domain/codigo-entrada.js';",
    "import { RepositorioBarbeariaAdmin } from '../nucleo/barbearia/infrastructure/repositorio-barbearia-admin.js';",
    'export const api = [cli, gerarCodigoEntrada, RepositorioBarbeariaAdmin];',
  ],
};

let codigo = 1;
try {
  for (const [arquivo, linhas] of Object.entries(violacoes)) {
    mkdirSync(arquivo.slice(0, arquivo.lastIndexOf('/')), { recursive: true });
    writeFileSync(arquivo, `${linhas.join('\n')}\n`);
  }
  for (const [arquivo, linhas] of Object.entries(arquivosAvulsos)) {
    mkdirSync(arquivo.slice(0, arquivo.lastIndexOf('/')), { recursive: true });
    writeFileSync(arquivo, `${linhas.join('\n')}\n`);
  }
  const { codigo: saida, saida: texto } = executarPnpm(['run', 'deps:verificar'], {
    silencioso: true,
  });
  console.log(texto);
  const regras = [
    'sem-ciclos',
    'domain-so-importa-domain',
    'domain-sem-frameworks',
    'application-sem-infrastructure-presentation',
    'infrastructure-sem-presentation',
    'presentation-so-importa-application',
    'modulos-sem-camadas-internas-de-outro-modulo',
    'nucleo-so-por-application',
    'api-sem-cli',
    'api-sem-conexao-administrativa',
  ];
  const faltando = regras.filter((regra) => !texto.includes(regra));
  if (saida === 0) {
    console.error('FALHA na prova: a verificação passou apesar das violações.');
  } else if (faltando.length > 0) {
    console.error(`FALHA na prova: regras não detectadas: ${faltando.join(', ')}`);
  } else {
    console.log(`Prova ok: violações detectadas (código ${saida}), todas as regras exercitadas.`);
    codigo = 0;
  }
} finally {
  rmSync(RAIZ, { recursive: true, force: true });
  rmSync(OUTRO, { recursive: true, force: true });
  rmSync(PROVA_CLI, { force: true });
  rmSync(PROVA_API, { force: true });
}
process.exit(codigo);
