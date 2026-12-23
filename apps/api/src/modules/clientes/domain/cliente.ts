import { normalizarEmail } from '../../../shared/email.js';
import { normalizarNome, TAMANHO_MAXIMO_NOME } from '../../../shared/texto.js';
import { normalizarCpf } from './cpf.js';
import { lerDataDeNascimento } from './data-nascimento.js';
import { DadosClienteInvalidosError, type ErroCampoDominio } from './erros.js';
import { normalizarTelefone } from './telefone.js';

export interface DadosCliente {
  nome: string;
  telefone: string | null;
  /** E-mail de contato; não é o e-mail da conta. */
  email: string | null;
  /** 11 dígitos. */
  cpf: string | null;
  /** `AAAA-MM-DD`. */
  dataNascimento: string | null;
  ativo: boolean;
}

export interface Cliente extends DadosCliente {
  id: string;
  contaId: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

export type EntradaCliente = { [campo in keyof DadosCliente]: unknown };
export type AlteracaoDeCliente = Partial<DadosCliente>;

const MENSAGENS: Record<keyof DadosCliente, string> = {
  nome: `Informe um nome de 1 a ${TAMANHO_MAXIMO_NOME} caracteres.`,
  telefone: 'Informe o telefone com DDD, ou com + e o código do país.',
  email: 'Informe um e-mail válido.',
  cpf: 'Informe um CPF válido.',
  dataNascimento: 'Informe uma data de 01/01/1900 até hoje.',
  ativo: 'Informe verdadeiro ou falso.',
};

/** `null`, vazio ou só espaços: o campo opcional fica sem valor. */
const vazio = (valor: unknown): boolean =>
  valor === null || (typeof valor === 'string' && valor.trim() === '');

/** Normaliza os campos enviados (`undefined` = não enviado) e acumula todos os erros. */
function lerCampos(entrada: EntradaCliente, hoje: string): AlteracaoDeCliente {
  const erros: ErroCampoDominio[] = [];
  const dados: AlteracaoDeCliente = {};
  const recusar = (campo: keyof DadosCliente): void => {
    erros.push({ campo, mensagem: MENSAGENS[campo] });
  };
  const opcional = (
    campo: 'telefone' | 'email' | 'cpf' | 'dataNascimento',
    ler: (valor: unknown) => string | undefined,
  ): void => {
    const valor = entrada[campo];
    if (valor === undefined) return;
    if (vazio(valor)) {
      dados[campo] = null;
      return;
    }
    const lido = ler(valor);
    if (lido === undefined) recusar(campo);
    else dados[campo] = lido;
  };

  if (entrada.nome !== undefined) {
    const nome = normalizarNome(entrada.nome);
    if (nome === undefined) recusar('nome');
    else dados.nome = nome;
  }
  opcional('telefone', normalizarTelefone);
  opcional('email', (valor) => (typeof valor === 'string' ? normalizarEmail(valor) : undefined));
  opcional('cpf', normalizarCpf);
  opcional('dataNascimento', (valor) => lerDataDeNascimento(valor, hoje));
  if (entrada.ativo !== undefined) {
    if (typeof entrada.ativo !== 'boolean') recusar('ativo');
    else dados.ativo = entrada.ativo;
  }
  if (erros.length > 0) throw new DadosClienteInvalidosError(erros);
  return dados;
}

/** Cadastro: o nome é obrigatório e o cliente nasce ativo quando `ativo` não vem. */
export function validarCliente(entrada: EntradaCliente, hoje: string): DadosCliente {
  // Nome ausente entra como inválido, para aparecer junto dos demais erros.
  const dados = lerCampos({ ...entrada, nome: entrada.nome ?? '' }, hoje);
  return {
    telefone: null,
    email: null,
    cpf: null,
    dataNascimento: null,
    ativo: true,
    ...dados,
    nome: dados.nome ?? '',
  };
}

/** Edição: só os campos enviados; sem nenhum, é erro. */
export function validarAlteracaoCliente(entrada: EntradaCliente, hoje: string): AlteracaoDeCliente {
  if (Object.values(entrada).every((valor) => valor === undefined)) {
    throw new DadosClienteInvalidosError([
      { campo: 'nome', mensagem: 'Informe ao menos um campo para alterar.' },
    ]);
  }
  return lerCampos(entrada, hoje);
}

/** O que de fato muda em relação ao atual; vazio = nada a gravar nem auditar. */
export function diferencasCliente(
  atual: DadosCliente,
  alteracao: AlteracaoDeCliente,
): AlteracaoDeCliente {
  return Object.fromEntries(
    Object.entries(alteracao).filter(
      ([campo, valor]) => atual[campo as keyof DadosCliente] !== valor,
    ),
  );
}
