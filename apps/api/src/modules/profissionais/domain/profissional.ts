import { normalizarNome, TAMANHO_MAXIMO_NOME } from '../../../shared/texto.js';
import { ehUuid } from '../../../shared/uuid.js';
import { DadosProfissionalInvalidosError, type ErroCampoDominio } from './erros.js';

export const MENSAGEM_NOME_INVALIDO = `Informe um nome de 1 a ${TAMANHO_MAXIMO_NOME} caracteres.`;
export const MENSAGEM_ESTADO_INVALIDO = 'Informe verdadeiro ou falso.';
export const SERVICOS_MAXIMOS = 200;
/** A mesma mensagem para id malformado, inexistente, de outra barbearia ou de serviço inativo novo. */
export const MENSAGEM_SERVICOS_INVALIDOS = `Escolha até ${SERVICOS_MAXIMOS} serviços ativos, sem repetição.`;

export interface DadosProfissional {
  nomeExibicao: string;
  ativo: boolean;
}

export interface Profissional extends DadosProfissional {
  id: string;
  contaId: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

export type EntradaProfissional = { [campo in keyof DadosProfissional | 'servicoIds']: unknown };

/** Lista de ids em minúsculas; `undefined` se não for lista de UUIDs, repetir ou passar do teto. */
function lerServicoIds(valor: unknown): string[] | undefined {
  if (!Array.isArray(valor) || valor.length > SERVICOS_MAXIMOS) return undefined;
  const ids = valor.flatMap((id: unknown) =>
    typeof id === 'string' && ehUuid(id) ? [id.toLowerCase()] : [],
  );
  return ids.length === valor.length && new Set(ids).size === ids.length ? ids : undefined;
}

/** Nasce ativo quando `ativo` não é enviado. Nomes repetidos são aceitos. */
export function validarProfissional(entrada: EntradaProfissional): {
  dados: DadosProfissional;
  servicoIds: string[];
} {
  const erros: ErroCampoDominio[] = [];
  const nomeExibicao = normalizarNome(entrada.nomeExibicao);
  if (nomeExibicao === undefined) {
    erros.push({ campo: 'nomeExibicao', mensagem: MENSAGEM_NOME_INVALIDO });
  }
  const ativo = entrada.ativo === undefined ? true : entrada.ativo;
  if (typeof ativo !== 'boolean') {
    erros.push({ campo: 'ativo', mensagem: MENSAGEM_ESTADO_INVALIDO });
  }
  const servicoIds = entrada.servicoIds === undefined ? [] : lerServicoIds(entrada.servicoIds);
  if (servicoIds === undefined) {
    erros.push({ campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS });
  }
  if (nomeExibicao === undefined || typeof ativo !== 'boolean' || servicoIds === undefined) {
    throw new DadosProfissionalInvalidosError(erros);
  }
  return { dados: { nomeExibicao, ativo }, servicoIds };
}

export type AlteracaoDeProfissional = Partial<DadosProfissional>;

/** Só os campos enviados (`undefined` = não enviado); sem nenhum, é erro. */
export function validarAlteracaoProfissional(entrada: EntradaProfissional): {
  dados: AlteracaoDeProfissional;
  servicoIds?: string[];
} {
  const { nomeExibicao, ativo } = entrada;
  if (nomeExibicao === undefined && ativo === undefined && entrada.servicoIds === undefined) {
    throw new DadosProfissionalInvalidosError([
      { campo: 'nomeExibicao', mensagem: 'Informe ao menos um campo para alterar.' },
    ]);
  }
  const alteracao: AlteracaoDeProfissional = {};
  const erros: ErroCampoDominio[] = [];
  if (nomeExibicao !== undefined) {
    const nome = normalizarNome(nomeExibicao);
    if (nome === undefined) {
      erros.push({ campo: 'nomeExibicao', mensagem: MENSAGEM_NOME_INVALIDO });
    } else alteracao.nomeExibicao = nome;
  }
  if (ativo !== undefined) {
    if (typeof ativo !== 'boolean') {
      erros.push({ campo: 'ativo', mensagem: MENSAGEM_ESTADO_INVALIDO });
    } else alteracao.ativo = ativo;
  }
  const servicoIds =
    entrada.servicoIds === undefined ? undefined : lerServicoIds(entrada.servicoIds);
  if (entrada.servicoIds !== undefined && servicoIds === undefined) {
    erros.push({ campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS });
  }
  if (erros.length > 0) throw new DadosProfissionalInvalidosError(erros);
  return { dados: alteracao, ...(servicoIds === undefined ? {} : { servicoIds }) };
}

/** Só o que entra e o que sai; o que permanece (mesmo inativo) não é revalidado. */
export function diferencaDeServicos(
  atuais: readonly string[],
  pedidos: readonly string[],
): { adicionar: string[]; remover: string[] } {
  return {
    adicionar: pedidos.filter((id) => !atuais.includes(id)),
    remover: atuais.filter((id) => !pedidos.includes(id)),
  };
}

/** O que de fato muda em relação ao atual; vazio = nada a gravar nem auditar. */
export function diferencasProfissional(
  atual: DadosProfissional,
  alteracao: AlteracaoDeProfissional,
): AlteracaoDeProfissional {
  return Object.fromEntries(
    Object.entries(alteracao).filter(
      ([campo, valor]) => atual[campo as keyof DadosProfissional] !== valor,
    ),
  );
}
