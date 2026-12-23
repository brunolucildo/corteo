import { ehUuid } from '../../../shared/uuid.js';
import { MENSAGEM_ESTADO_INVALIDO, MENSAGEM_NOME_INVALIDO } from './categoria.js';
import {
  DadosCatalogoInvalidosError,
  IntervaloDeInicioInvalidoError,
  type ErroCampoDominio,
} from './erros.js';
import { normalizarDescricao, normalizarNome, TAMANHO_MAXIMO_DESCRICAO } from './texto.js';

export const PRECO_MAXIMO_CENTAVOS = 10_000_000;
export const MINUTOS_MAXIMOS = 1440;
export const INTERVALO_INICIO_PADRAO = 15;
/** A mesma mensagem para id malformado, inexistente, de outra barbearia ou de categoria inativa. */
export const MENSAGEM_CATEGORIA_INVALIDA = 'Escolha uma categoria ativa.';

export interface DadosServico {
  categoriaId: string;
  nome: string;
  descricao: string | null;
  precoCentavos: number;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
  /** De quantos em quantos minutos os inícios são oferecidos (spec 0012). */
  intervaloInicioMinutos: number;
}

export interface Servico extends Omit<DadosServico, 'categoriaId'> {
  id: string;
  categoria: { id: string; nome: string };
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

/** O intervalo de início é opcional na criação: ausente vale o padrão. */
export type EntradaServico = {
  [campo in Exclude<keyof DadosServico, 'intervaloInicioMinutos'>]: unknown;
} & { intervaloInicioMinutos?: unknown };

/** Só inteiro vindo do JSON: texto, decimal e fora da faixa são recusados (nada é convertido). */
function inteiroEntre(valor: unknown, minimo: number, maximo: number): number | undefined {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= minimo && valor <= maximo
    ? valor
    : undefined;
}

type Campo = keyof DadosServico;

const VALIDADORES: {
  [campo in Campo]: {
    validar: (valor: unknown) => DadosServico[campo] | undefined;
    mensagem: string;
  };
} = {
  categoriaId: {
    validar: (valor) =>
      typeof valor === 'string' && ehUuid(valor) ? valor.toLowerCase() : undefined,
    mensagem: MENSAGEM_CATEGORIA_INVALIDA,
  },
  nome: { validar: normalizarNome, mensagem: MENSAGEM_NOME_INVALIDO },
  descricao: {
    validar: normalizarDescricao,
    mensagem: `A descrição deve ser um texto de até ${TAMANHO_MAXIMO_DESCRICAO} caracteres.`,
  },
  precoCentavos: {
    validar: (valor) => inteiroEntre(valor, 0, PRECO_MAXIMO_CENTAVOS),
    mensagem: `O preço em centavos deve ser um inteiro de 0 a ${PRECO_MAXIMO_CENTAVOS}.`,
  },
  duracaoMinutos: {
    validar: (valor) => inteiroEntre(valor, 1, MINUTOS_MAXIMOS),
    mensagem: `A duração deve ser um número inteiro de 1 a ${MINUTOS_MAXIMOS} minutos.`,
  },
  tempoAdicionalMinutos: {
    validar: (valor) => inteiroEntre(valor, 0, MINUTOS_MAXIMOS),
    mensagem: `O tempo adicional deve ser um número inteiro de 0 a ${MINUTOS_MAXIMOS} minutos.`,
  },
  intervaloInicioMinutos: {
    validar: (valor) => inteiroEntre(valor, 1, MINUTOS_MAXIMOS),
    mensagem: `O intervalo de início deve ser um número inteiro de 1 a ${MINUTOS_MAXIMOS} minutos.`,
  },
};

/** Valida só os campos pedidos e devolve todos os erros de uma vez. */
function validarCampos(
  entrada: EntradaServico,
  campos: readonly Campo[],
  errosAnteriores: readonly ErroCampoDominio[] = [],
): Partial<DadosServico> {
  const erros = [...errosAnteriores];
  const validos: [Campo, DadosServico[Campo]][] = [];
  for (const campo of campos) {
    const { validar, mensagem } = VALIDADORES[campo];
    const valor = validar(entrada[campo]);
    if (valor === undefined) erros.push({ campo, mensagem });
    else validos.push([campo, valor]);
  }
  if (erros.length > 0) {
    const soOIntervalo = erros.every((erro) => erro.campo === 'intervaloInicioMinutos');
    throw soOIntervalo
      ? new IntervaloDeInicioInvalidoError(erros)
      : new DadosCatalogoInvalidosError(erros);
  }
  return Object.fromEntries(validos);
}

const CAMPOS = Object.keys(VALIDADORES) as Campo[];

export function validarServico(entrada: EntradaServico): DadosServico {
  // Com todos os campos pedidos e sem erro, o resultado está completo.
  const { intervaloInicioMinutos: intervalo } = entrada;
  const completa = {
    ...entrada,
    intervaloInicioMinutos: intervalo === undefined ? INTERVALO_INICIO_PADRAO : intervalo,
  };
  return validarCampos(completa, CAMPOS) as DadosServico;
}

export type AlteracaoDeServico = Partial<DadosServico & { ativo: boolean }>;
export type EntradaAlteracaoServico = EntradaServico & { ativo?: unknown };

/** Só os campos enviados (`undefined` = não enviado); sem nenhum, é erro. */
export function validarAlteracaoServico(entrada: EntradaAlteracaoServico): AlteracaoDeServico {
  const enviados = CAMPOS.filter((campo) => entrada[campo] !== undefined);
  const { ativo } = entrada;
  if (enviados.length === 0 && ativo === undefined) {
    throw new DadosCatalogoInvalidosError([
      { campo: 'nome', mensagem: 'Informe ao menos um campo para alterar.' },
    ]);
  }
  const extras: ErroCampoDominio[] =
    ativo === undefined || typeof ativo === 'boolean'
      ? []
      : [{ campo: 'ativo', mensagem: MENSAGEM_ESTADO_INVALIDO }];
  const campos = validarCampos(entrada, enviados, extras);
  return typeof ativo === 'boolean' ? { ...campos, ativo } : campos;
}

/** O que de fato muda em relação ao serviço atual; vazio = nada a gravar. */
export function diferencasServico(
  atual: AlteracaoDeServico,
  alteracao: AlteracaoDeServico,
): AlteracaoDeServico {
  return Object.fromEntries(
    Object.entries(alteracao).filter(
      ([campo, valor]) => atual[campo as keyof AlteracaoDeServico] !== valor,
    ),
  );
}

/**
 * Qual categoria precisa estar ativa para gravar: a nova, quando há troca; a atual, quando o serviço
 * é reativado. Fora disso, nada (serviço inativo pode manter categoria inativa).
 */
export function categoriaAExigir(
  atual: { categoriaId: string },
  mudancas: AlteracaoDeServico,
): { categoriaId: string; motivo: 'troca' | 'reativacao' } | undefined {
  if (mudancas.categoriaId !== undefined) {
    return { categoriaId: mudancas.categoriaId, motivo: 'troca' };
  }
  return mudancas.ativo === true
    ? { categoriaId: atual.categoriaId, motivo: 'reativacao' }
    : undefined;
}
