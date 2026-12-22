// Provisiona os papéis de banco da aplicação (spec 0002, ADR 0004). Idempotente.
// Roda como superusuário (POSTGRES_*), ANTES das migrations: `pnpm db:up` → `pnpm db:papeis` → `pnpm db:migrate`.
// Executado direto pelo Node (remoção de tipos): sem enums, sem propriedades de parâmetro e sem
// imports relativos. Nunca imprime URL nem senha.
import pg from 'pg';

export const PAPEL_APP = 'corteo_app';
export const PAPEL_ADMIN = 'corteo_admin';

export interface OpcoesPapeis {
  /** Nome do banco no qual os papéis recebem permissão de conexão. */
  banco: string;
  senhaApp: string;
  senhaAdmin: string;
}

/**
 * Cria ou atualiza os dois papéis e as permissões mínimas. `cliente` é uma conexão de superusuário.
 * Reutilizada pelos testes de integração (helper único de ambiente).
 */
export async function provisionarPapeis(cliente: pg.Client, opcoes: OpcoesPapeis): Promise<void> {
  const banco = cliente.escapeIdentifier(opcoes.banco);
  const definir = async (papel: string, atributos: string, senha: string): Promise<void> => {
    const existe = await cliente.query('select 1 from pg_roles where rolname = $1', [papel]);
    const verbo = existe.rowCount === 0 ? 'CREATE' : 'ALTER';
    // CREATE/ALTER ROLE não aceitam parâmetros: literal escapado pelo próprio driver.
    await cliente.query(
      `${verbo} ROLE ${cliente.escapeIdentifier(papel)} WITH LOGIN ${atributos} PASSWORD ${cliente.escapeLiteral(senha)}`,
    );
  };

  await cliente.query('BEGIN');
  try {
    await definir(
      PAPEL_APP,
      'NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION',
      opcoes.senhaApp,
    );
    await definir(
      PAPEL_ADMIN,
      'NOSUPERUSER BYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION',
      opcoes.senhaAdmin,
    );

    // A aplicação nunca pode ser membro (nem alcançar) o papel administrativo.
    await cliente.query(`REVOKE ${PAPEL_ADMIN} FROM ${PAPEL_APP}`);
    await cliente.query(`GRANT CONNECT ON DATABASE ${banco} TO ${PAPEL_APP}`);
    await cliente.query(`GRANT USAGE ON SCHEMA public TO ${PAPEL_APP}`);
    await cliente.query(`GRANT CONNECT, CREATE ON DATABASE ${banco} TO ${PAPEL_ADMIN}`);
    await cliente.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${PAPEL_ADMIN}`);

    await transferirSchemaDrizzle(cliente);
    await cliente.query('COMMIT');
  } catch (erro) {
    await cliente.query('ROLLBACK');
    throw erro;
  }
}

/**
 * Banco criado antes desta spec: o schema `drizzle` (controle de migrations) pertence ao superusuário.
 * O papel administrativo precisa ser o dono para continuar migrando, sem apagar o volume.
 */
async function transferirSchemaDrizzle(cliente: pg.Client): Promise<void> {
  const schema = await cliente.query(
    `select 1 from pg_namespace n where n.nspname = 'drizzle' and n.nspowner = (select oid from pg_roles where rolname = current_user)`,
  );
  if (schema.rowCount === 0) return;

  await cliente.query(`ALTER SCHEMA drizzle OWNER TO ${PAPEL_ADMIN}`);
  const objetos = (tipo: string) =>
    cliente.query<{ nome: string }>(
      `select c.relname as nome from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'drizzle' and c.relkind = $1
          and c.relowner = (select oid from pg_roles where rolname = current_user)`,
      [tipo],
    );
  // Trocar o dono da tabela leva junto as sequências ligadas a ela.
  for (const { nome } of (await objetos('r')).rows) {
    await cliente.query(
      `ALTER TABLE drizzle.${cliente.escapeIdentifier(nome)} OWNER TO ${PAPEL_ADMIN}`,
    );
  }
  for (const { nome } of (await objetos('S')).rows) {
    await cliente.query(
      `ALTER SEQUENCE drizzle.${cliente.escapeIdentifier(nome)} OWNER TO ${PAPEL_ADMIN}`,
    );
  }
}

function senhaDaUrl(urlTexto: string | undefined, papel: string, variavel: string): string {
  if (!urlTexto) throw new Error(`${variavel} não definida (veja .env.example)`);
  let url: URL;
  try {
    url = new URL(urlTexto);
  } catch {
    throw new Error(`${variavel} não é uma URL válida`);
  }
  if (decodeURIComponent(url.username) !== papel) {
    throw new Error(`${variavel} deve usar o usuário ${papel}`);
  }
  const senha = decodeURIComponent(url.password);
  if (!senha) throw new Error(`${variavel} sem senha`);
  return senha;
}

/** Lê o ambiente, conecta como superusuário e provisiona. Devolve o código de saída. */
export async function executarProvisionamento(
  env: NodeJS.ProcessEnv,
  saida: (linha: string) => void = console.log,
  saidaErro: (linha: string) => void = console.error,
): Promise<number> {
  let cliente: pg.Client | undefined;
  try {
    const banco = env['POSTGRES_DB'];
    const usuario = env['POSTGRES_USER'];
    const senhaSuper = env['POSTGRES_PASSWORD'];
    if (!banco || !usuario || !senhaSuper) {
      throw new Error('POSTGRES_USER, POSTGRES_PASSWORD e POSTGRES_DB são obrigatórias');
    }
    const senhaApp = senhaDaUrl(env['DATABASE_URL'], PAPEL_APP, 'DATABASE_URL');
    const senhaAdmin = senhaDaUrl(env['DATABASE_ADMIN_URL'], PAPEL_ADMIN, 'DATABASE_ADMIN_URL');

    cliente = new pg.Client({
      host: env['POSTGRES_HOST'] ?? '127.0.0.1',
      port: Number(env['POSTGRES_PORTA'] ?? 5432),
      user: usuario,
      password: senhaSuper,
      database: banco,
      connectionTimeoutMillis: 5000,
    });
    await cliente.connect();
    await provisionarPapeis(cliente, { banco, senhaApp, senhaAdmin });
    saida(`Papéis ${PAPEL_APP} e ${PAPEL_ADMIN} provisionados no banco ${banco}.`);
    return 0;
  } catch (erro) {
    // Só a mensagem: o objeto de erro do driver pode carregar parâmetros de conexão.
    const motivo = erro instanceof Error ? erro.message : 'erro desconhecido';
    saidaErro(`Falha ao provisionar os papéis de banco: ${motivo}`);
    return 1;
  } finally {
    await cliente?.end().catch(() => undefined);
  }
}

if (import.meta.main) {
  process.exitCode = await executarProvisionamento(process.env);
}
