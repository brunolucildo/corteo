// CLI de reconciliação (spec 0009, R4): cria o cadastro de cliente que faltar para vínculos de papel
// cliente (ex.: evento perdido). Papel ADMINISTRATIVO (`DATABASE_ADMIN_URL`), sem Nest.
//   pnpm --filter @corteo/api run cliente:reconciliar
// Saída: 0 concluído · 1 erro (banco, configuração) · 2 entrada inválida. Só imprime a quantidade.
import { parseArgs } from 'node:util';
import { reconciliarClientes } from '../modules/clientes/infrastructure/reconciliacao-clientes-admin.js';
import { abrirConexaoAdmin } from './conexao-admin.js';

export const SAIDA_OK = 0;
export const SAIDA_ERRO = 1;
export const SAIDA_ENTRADA_INVALIDA = 2;

const USO = [
  'Uso: cliente:reconciliar',
  '  Cria o cadastro dos vínculos de cliente que ainda não têm um (pode repetir).',
  '  --ajuda   mostra este texto',
].join('\n');

type Saida = (linha: string) => void;

export async function executarReconciliarClientes(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  saida: Saida = console.log,
  saidaErro: Saida = console.error,
): Promise<number> {
  let ajuda: boolean | undefined;
  try {
    ajuda = parseArgs({
      args: [...argv],
      options: { ajuda: { type: 'boolean' } },
      strict: true,
      allowPositionals: false,
    }).values.ajuda;
  } catch {
    saidaErro('Argumentos inválidos.');
    saidaErro(USO);
    return SAIDA_ENTRADA_INVALIDA;
  }
  if (ajuda) {
    saida(USO);
    return SAIDA_OK;
  }

  const url = env['DATABASE_ADMIN_URL'];
  if (!url) {
    saidaErro('DATABASE_ADMIN_URL não definida (veja .env.example).');
    return SAIDA_ERRO;
  }

  const conexao = abrirConexaoAdmin(url);
  try {
    const criados = await reconciliarClientes(conexao.banco, new Date());
    saida(`Clientes criados: ${criados}`);
    return SAIDA_OK;
  } catch (erro) {
    // Nunca imprime a mensagem do driver: o detalhe do PostgreSQL pode trazer dado pessoal.
    const causa = (erro as { cause?: { code?: unknown } }).cause?.code;
    const codigoDoErro = (erro as { code?: unknown }).code;
    const detalhe = [causa, codigoDoErro].find((c): c is string => typeof c === 'string');
    saidaErro(
      `Falha de banco: não foi possível reconciliar os clientes${detalhe ? ` (${detalhe})` : ''}. Verifique DATABASE_ADMIN_URL e se o banco está acessível.`,
    );
    return SAIDA_ERRO;
  } finally {
    await conexao.encerrar().catch(() => undefined);
  }
}

if (import.meta.main) {
  process.exitCode = await executarReconciliarClientes(process.argv.slice(2), process.env);
}
