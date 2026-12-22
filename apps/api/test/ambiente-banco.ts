// Helper ÚNICO dos testes de integração (spec 0002): contêiner PostgreSQL próprio → papéis com senha
// aleatória (mesma função do `pnpm db:papeis`) → migrations como papel administrativo → conexão da app.
// Nenhum teste de integração deve criar contêiner ou papéis por conta própria.
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { provisionarPapeis, PAPEL_ADMIN, PAPEL_APP } from '../scripts/db-papeis.js';

export const PASTA_MIGRATIONS = fileURLToPath(new URL('../drizzle', import.meta.url));

export interface AmbienteBanco {
  contenedor: StartedPostgreSqlContainer;
  /** Superusuário do contêiner (só para preparar o cenário; nunca para exercitar o código). */
  urlSuper: string;
  /** Papel da aplicação (`corteo_app`, sem BYPASSRLS). */
  urlApp: string;
  /** Papel administrativo (`corteo_admin`): migrations e preparação de dados de teste. */
  urlAdmin: string;
  /** Pool administrativo, já criado (preparação de cenário). */
  poolAdmin: pg.Pool;
  parar(): Promise<void>;
}

export interface OpcoesAmbiente {
  /** Padrão true. Com false, só provisiona os papéis (o teste aplica as migrations). */
  migrar?: boolean;
  /** Executado como superusuário depois de criar o contêiner e antes dos papéis. */
  preparar?: (superusuario: pg.Client) => Promise<void>;
}

function comCredenciais(urlBase: string, usuario: string, senha: string): string {
  const url = new URL(urlBase);
  url.username = usuario;
  url.password = senha;
  return url.toString();
}

export async function migrarComoAdmin(urlAdmin: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: urlAdmin, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: PASTA_MIGRATIONS });
  } finally {
    await pool.end();
  }
}

export async function subirAmbienteBanco(opcoes: OpcoesAmbiente = {}): Promise<AmbienteBanco> {
  const contenedor = await new PostgreSqlContainer('postgres:18-alpine').start();
  const urlSuper = contenedor.getConnectionUri();
  const senhaApp = randomBytes(16).toString('hex');
  const senhaAdmin = randomBytes(16).toString('hex');

  const superusuario = new pg.Client({ connectionString: urlSuper });
  await superusuario.connect();
  try {
    await opcoes.preparar?.(superusuario);
    await provisionarPapeis(superusuario, {
      banco: contenedor.getDatabase(),
      senhaApp,
      senhaAdmin,
    });
  } finally {
    await superusuario.end();
  }

  const urlApp = comCredenciais(urlSuper, PAPEL_APP, senhaApp);
  const urlAdmin = comCredenciais(urlSuper, PAPEL_ADMIN, senhaAdmin);
  if (opcoes.migrar ?? true) await migrarComoAdmin(urlAdmin);

  const poolAdmin = new pg.Pool({ connectionString: urlAdmin, max: 2 });
  // Testes que derrubam o contêiner não podem matar o processo com 'error' de conexão ociosa.
  poolAdmin.on('error', () => undefined);
  return {
    contenedor,
    urlSuper,
    urlApp,
    urlAdmin,
    poolAdmin,
    async parar() {
      await poolAdmin.end().catch(() => undefined);
      await contenedor.stop().catch(() => undefined);
    },
  };
}
