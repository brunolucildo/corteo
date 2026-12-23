import { DadosCatalogoInvalidosError, type ErroCampoDominio } from './erros.js';
import { normalizarNome, TAMANHO_MAXIMO_NOME } from './texto.js';

export interface DadosCategoria {
  nome: string;
}

export interface Categoria extends DadosCategoria {
  id: string;
  ativa: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

export const MENSAGEM_NOME_INVALIDO = `Informe um nome de 1 a ${TAMANHO_MAXIMO_NOME} caracteres.`;

export const MENSAGEM_ESTADO_INVALIDO = 'Informe verdadeiro ou falso.';

export function validarCategoria(entrada: { nome: unknown }): DadosCategoria {
  const nome = normalizarNome(entrada.nome);
  if (nome === undefined) {
    throw new DadosCatalogoInvalidosError([{ campo: 'nome', mensagem: MENSAGEM_NOME_INVALIDO }]);
  }
  return { nome };
}

export type AlteracaoDeCategoria = Partial<DadosCategoria & { ativa: boolean }>;

/** Só os campos enviados (`undefined` = não enviado); sem nenhum, é erro. */
export function validarAlteracaoCategoria(entrada: {
  nome?: unknown;
  ativa?: unknown;
}): AlteracaoDeCategoria {
  const erros: ErroCampoDominio[] = [];
  const nome = entrada.nome === undefined ? undefined : normalizarNome(entrada.nome);
  if (entrada.nome !== undefined && nome === undefined) {
    erros.push({ campo: 'nome', mensagem: MENSAGEM_NOME_INVALIDO });
  }
  const ativa = typeof entrada.ativa === 'boolean' ? entrada.ativa : undefined;
  if (entrada.ativa !== undefined && ativa === undefined) {
    erros.push({ campo: 'ativa', mensagem: MENSAGEM_ESTADO_INVALIDO });
  }
  if (entrada.nome === undefined && entrada.ativa === undefined) {
    erros.push({ campo: 'nome', mensagem: 'Informe ao menos um campo para alterar.' });
  }
  if (erros.length > 0) throw new DadosCatalogoInvalidosError(erros);
  return { ...(nome === undefined ? {} : { nome }), ...(ativa === undefined ? {} : { ativa }) };
}

/** O que de fato muda; vazio = nada a gravar. */
export function diferencasCategoria(
  atual: DadosCategoria & { ativa: boolean },
  alteracao: AlteracaoDeCategoria,
): AlteracaoDeCategoria {
  return Object.fromEntries(
    Object.entries(alteracao).filter(
      ([campo, valor]) => atual[campo as keyof AlteracaoDeCategoria] !== valor,
    ),
  );
}

/** Categoria com serviços ativos não pode ser desativada (spec 0006, R3). */
export function podeDesativarCategoria(servicosAtivos: number): boolean {
  return servicosAtivos === 0;
}
