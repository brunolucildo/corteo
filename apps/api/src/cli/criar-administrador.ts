// CLI do primeiro administrador (spec 0005, R6): vincula uma conta EXISTENTE a uma barbearia. Papel
// ADMINISTRATIVO (`DATABASE_ADMIN_URL`), sem Nest, sem dependência nova.
//   pnpm --filter @corteo/api run vinculo:criar-administrador --email <e-mail> --codigo <código>
// Saída: 0 criado · 1 erro (banco, configuração) · 2 entrada inválida · 3 conta já vinculada ·
// 4 conta ou barbearia não encontrada. O e-mail nunca é impresso.
import { parseArgs } from 'node:util';
import { normalizarEmail } from '../modules/identidade-acesso/domain/email.js';
import { RepositorioVinculoAdmin } from '../modules/identidade-acesso/infrastructure/repositorio-vinculo-admin.js';
import { normalizarCodigoEntrada } from '../nucleo/barbearia/domain/codigo-entrada.js';
import { CodigoEntradaInvalidoError } from '../nucleo/barbearia/domain/erros.js';
import { abrirConexaoAdmin } from './conexao-admin.js';

export const SAIDA_OK = 0;
export const SAIDA_ERRO = 1;
export const SAIDA_ENTRADA_INVALIDA = 2;
export const SAIDA_JA_VINCULADA = 3;
export const SAIDA_NAO_ENCONTRADO = 4;

const USO = [
  'Uso: vinculo:criar-administrador --email <e-mail> --codigo <código da barbearia>',
  '  --email   e-mail de uma conta já cadastrada (obrigatório)',
  '  --codigo  código de entrada da barbearia (obrigatório)',
  '  --ajuda   mostra este texto',
].join('\n');

type Saida = (linha: string) => void;

export async function executarCriarAdministrador(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  saida: Saida = console.log,
  saidaErro: Saida = console.error,
): Promise<number> {
  let argumentos: { email?: string; codigo?: string; ajuda?: boolean };
  try {
    argumentos = parseArgs({
      args: [...argv],
      options: {
        email: { type: 'string' },
        codigo: { type: 'string' },
        ajuda: { type: 'boolean' },
      },
      strict: true,
      allowPositionals: false,
    }).values;
  } catch {
    // A mensagem do parseArgs ecoa o argumento recusado, que pode ser o e-mail.
    saidaErro('Argumentos inválidos.');
    saidaErro(USO);
    return SAIDA_ENTRADA_INVALIDA;
  }

  if (argumentos.ajuda) {
    saida(USO);
    return SAIDA_OK;
  }
  if (argumentos.email === undefined || argumentos.codigo === undefined) {
    saidaErro('Informe --email e --codigo.');
    saidaErro(USO);
    return SAIDA_ENTRADA_INVALIDA;
  }

  // Valida tudo ANTES de abrir conexão: entrada inválida nunca toca o banco.
  const email = normalizarEmail(argumentos.email);
  if (email === undefined) {
    saidaErro('Entrada inválida: e-mail.');
    return SAIDA_ENTRADA_INVALIDA;
  }
  let codigo: string;
  try {
    codigo = normalizarCodigoEntrada(argumentos.codigo);
  } catch (erro) {
    if (erro instanceof CodigoEntradaInvalidoError) {
      saidaErro(`Entrada inválida: ${erro.message}`);
      return SAIDA_ENTRADA_INVALIDA;
    }
    throw erro;
  }

  const url = env['DATABASE_ADMIN_URL'];
  if (!url) {
    saidaErro('DATABASE_ADMIN_URL não definida (veja .env.example).');
    return SAIDA_ERRO;
  }

  const conexao = abrirConexaoAdmin(url);
  try {
    const resultado = await new RepositorioVinculoAdmin(conexao.banco).criar({
      emailNormalizado: email,
      codigoEntrada: codigo,
      criadoEm: new Date(),
    });
    switch (resultado.tipo) {
      case 'criado':
        saida('Administrador vinculado.');
        saida(`Barbearia: ${resultado.barbeariaId}`);
        return SAIDA_OK;
      case 'ja_vinculada':
        saidaErro('Esta conta já tem vínculo com esta barbearia; nada foi alterado.');
        return SAIDA_JA_VINCULADA;
      case 'conta_inexistente':
        saidaErro('Conta não encontrada: cadastre a conta antes de vinculá-la.');
        return SAIDA_NAO_ENCONTRADO;
      case 'barbearia_inexistente':
        saidaErro('Barbearia não encontrada ou inativa: confira o código.');
        return SAIDA_NAO_ENCONTRADO;
    }
  } catch (erro) {
    // Nunca imprime a mensagem do driver/Drizzle (traz SQL e parâmetros, inclusive o e-mail).
    const causa = (erro as { cause?: { code?: unknown } }).cause?.code;
    const codigoDoErro = (erro as { code?: unknown }).code;
    const detalhe = [causa, codigoDoErro].find((c): c is string => typeof c === 'string');
    saidaErro(
      `Falha de banco: não foi possível vincular o administrador${detalhe ? ` (${detalhe})` : ''}. Verifique DATABASE_ADMIN_URL e se o banco está acessível.`,
    );
    return SAIDA_ERRO;
  } finally {
    await conexao.encerrar().catch(() => undefined);
  }
}

if (import.meta.main) {
  process.exitCode = await executarCriarAdministrador(process.argv.slice(2), process.env);
}
