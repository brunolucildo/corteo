// Regras de dependência entre camadas e módulos (ARCHITECTURE.md §5.2 e §5.4, ADR 0003).
// Verificação à parte (`pnpm deps:verificar`): fora do gate de merge.
const MODULOS = '^apps/api/src/modules/';
const FRAMEWORKS = '(^|/)node_modules/(@nestjs|drizzle-orm|drizzle-kit|pg|express|rxjs)(/|$)';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'sem-ciclos',
      comment: 'Dependências circulares não são permitidas.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-so-importa-domain',
      comment: 'domain não importa application, infrastructure nem presentation.',
      severity: 'error',
      from: { path: `${MODULOS}[^/]+/domain/` },
      to: { path: `${MODULOS}[^/]+/(application|infrastructure|presentation)/` },
    },
    {
      name: 'domain-sem-frameworks',
      comment: 'domain não importa frameworks nem banco (NestJS, Drizzle, pg, Express, RxJS).',
      severity: 'error',
      from: { path: `${MODULOS}[^/]+/domain/` },
      to: { path: FRAMEWORKS },
    },
    {
      name: 'application-sem-infrastructure-presentation',
      comment: 'application não importa infrastructure nem presentation.',
      severity: 'error',
      from: { path: `${MODULOS}[^/]+/application/` },
      to: { path: `${MODULOS}[^/]+/(infrastructure|presentation)/` },
    },
    {
      name: 'infrastructure-sem-presentation',
      comment: 'infrastructure não importa presentation.',
      severity: 'error',
      from: { path: `${MODULOS}[^/]+/infrastructure/` },
      to: { path: `${MODULOS}[^/]+/presentation/` },
    },
    {
      name: 'presentation-so-importa-application',
      comment: 'presentation não importa infrastructure nem domain diretamente.',
      severity: 'error',
      from: { path: `${MODULOS}[^/]+/presentation/` },
      to: { path: `${MODULOS}[^/]+/(infrastructure|domain)/` },
    },
    {
      name: 'modulos-sem-camadas-internas-de-outro-modulo',
      comment: 'Um módulo não importa as camadas internas de outro módulo (ADR 0003).',
      severity: 'error',
      from: { path: `${MODULOS}([^/]+)/` },
      to: {
        path: `${MODULOS}[^/]+/(domain|application|infrastructure|presentation)/`,
        pathNot: `${MODULOS}$1/`,
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'apps/api/tsconfig.json' },
    tsPreCompilationDeps: true,
    exclude: { path: '(^|/)dist/' },
  },
};
