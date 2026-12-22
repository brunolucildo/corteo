// CLI de criação de barbearia (spec 0002, R6). Papel ADMINISTRATIVO (`DATABASE_ADMIN_URL`): é a única
// porta de escrita em `barbearia`; a API só lê. Sem Nest, sem dependência nova.
//   pnpm --filter @corteo/api run barbearia:criar --nome "Minha Barbearia" --fuso America/Sao_Paulo [--codigo ABCD2345]
// Saída: 0 criada · 1 erro (banco, configuração) · 2 entrada inválida · 3 código duplicado.
import { parseArgs } from 'node:util';
import { CriarBarbearia } from '../nucleo/barbearia/application/criar-barbearia.js';
import {
  CodigoEntradaDuplicadoError,
  GeracaoDeCodigoEsgotadaError,
} from '../nucleo/barbearia/application/erros.js';
import { novaBarbearia } from '../nucleo/barbearia/domain/barbearia.js';
import {
  CodigoEntradaInvalidoError,
  FusoHorarioInvalidoError,
  NomeBarbeariaInvalidoError,
} from '../nucleo/barbearia/domain/erros.js';
import { RepositorioBarbeariaAdmin } from '../nucleo/barbearia/infrastructure/repositorio-barbearia-admin.js';
import { abrirConexaoAdmin } from './conexao-admin.js';

export const SAIDA_OK = 0;
export const SAIDA_ERRO = 1;
export const SAIDA_ENTRADA_INVALIDA = 2;
export const SAIDA_DUPLICADO = 3;

const USO = [
  'Uso: barbearia:criar --nome <nome> --fuso <fuso IANA> [--codigo <8 caracteres>]',
  '  --nome    nome da barbearia (obrigatório)',
  '  --fuso    fuso horário IANA, por exemplo America/Sao_Paulo (obrigatório)',
  '  --codigo  código de entrada (opcional; sem ele, é gerado): 8 caracteres entre 2-9 e A-Z, sem I, L e O',
  '  --ajuda   mostra este texto',
].join('\n');

type Saida = (linha: string) => void;

export async function executarCriarBarbearia(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  saida: Saida = console.log,
  saidaErro: Saida = console.error,
): Promise<number> {
  let argumentos: { nome?: string; fuso?: string; codigo?: string; ajuda?: boolean };
  try {
    argumentos = parseArgs({
      args: [...argv],
      options: {
        nome: { type: 'string' },
        fuso: { type: 'string' },
        codigo: { type: 'string' },
        ajuda: { type: 'boolean' },
      },
      strict: true,
      allowPositionals: false,
    }).values;
  } catch (erro) {
    // Mensagem do próprio parseArgs: só descreve a opção inválida, sem dados sensíveis.
    saidaErro(
      `Argumentos inválidos: ${erro instanceof Error ? erro.message : 'erro desconhecido'}`,
    );
    saidaErro(USO);
    return SAIDA_ENTRADA_INVALIDA;
  }

  if (argumentos.ajuda) {
    saida(USO);
    return SAIDA_OK;
  }
  if (argumentos.nome === undefined || argumentos.fuso === undefined) {
    saidaErro('Informe --nome e --fuso.');
    saidaErro(USO);
    return SAIDA_ENTRADA_INVALIDA;
  }

  const dados = {
    nome: argumentos.nome,
    fusoHorario: argumentos.fuso,
    ...(argumentos.codigo === undefined ? {} : { codigoEntrada: argumentos.codigo }),
  };

  // Valida tudo ANTES de abrir conexão: entrada inválida nunca toca o banco.
  try {
    novaBarbearia(dados);
  } catch (erro) {
    if (
      erro instanceof FusoHorarioInvalidoError ||
      erro instanceof CodigoEntradaInvalidoError ||
      erro instanceof NomeBarbeariaInvalidoError
    ) {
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
    const criada = await new CriarBarbearia(new RepositorioBarbeariaAdmin(conexao.banco)).executar(
      dados,
    );
    saida('Barbearia criada.');
    saida(`Código de entrada: ${criada.codigoEntrada}`);
    return SAIDA_OK;
  } catch (erro) {
    if (erro instanceof CodigoEntradaDuplicadoError) {
      saidaErro('Código de entrada duplicado: já existe uma barbearia com este código.');
      return SAIDA_DUPLICADO;
    }
    if (erro instanceof GeracaoDeCodigoEsgotadaError) {
      saidaErro('Não foi possível gerar um código único. Tente novamente.');
      return SAIDA_ERRO;
    }
    // Nunca imprime a mensagem do driver/Drizzle (traz SQL, parâmetros e parte da conexão).
    const causa = (erro as { cause?: { code?: unknown } }).cause?.code;
    const codigo = (erro as { code?: unknown }).code;
    const detalhe = [causa, codigo].find((c): c is string => typeof c === 'string');
    saidaErro(
      `Falha de banco: não foi possível criar a barbearia${detalhe ? ` (${detalhe})` : ''}. Verifique DATABASE_ADMIN_URL e se o banco está acessível.`,
    );
    return SAIDA_ERRO;
  } finally {
    await conexao.encerrar().catch(() => undefined);
  }
}

if (import.meta.main) {
  process.exitCode = await executarCriarBarbearia(process.argv.slice(2), process.env);
}
