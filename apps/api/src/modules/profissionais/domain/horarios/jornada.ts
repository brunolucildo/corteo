import { DadosProfissionalInvalidosError, type ErroCampoDominio } from '../erros.js';
import { lerMinuto, unirContiguos, type Trecho } from './horario.js';

export const TRECHOS_POR_DIA = 10;
export const MENSAGEM_DIA_INVALIDO = 'Informe um dia da semana de 0 (domingo) a 6 (sábado).';
export const MENSAGEM_TRECHOS_INVALIDOS = `Informe até ${TRECHOS_POR_DIA} horários com início anterior ao fim (HH:MM; o fim aceita 24:00).`;
export const MENSAGEM_FAIXAS_SOBREPOSTAS = 'As faixas não podem se sobrepor.';

export interface DiaDeTrabalho {
  faixas: Trecho[];
  intervalos: Trecho[];
}

export function lerDiaSemana(valor: string): number {
  if (!/^[0-6]$/.test(valor)) {
    throw new DadosProfissionalInvalidosError([
      { campo: 'diaSemana', mensagem: MENSAGEM_DIA_INVALIDO },
    ]);
  }
  return Number(valor);
}

/** Lista ordenada por início; `undefined` se o formato, um item ou o tamanho forem inválidos. */
function lerTrechos(valor: unknown): Trecho[] | undefined {
  if (!Array.isArray(valor) || valor.length > TRECHOS_POR_DIA) return undefined;
  const trechos = valor.flatMap((item: unknown) => {
    const { inicio, fim } = (item ?? {}) as { inicio?: unknown; fim?: unknown };
    const inicioMinuto = lerMinuto(inicio, false);
    const fimMinuto = lerMinuto(fim, true);
    return inicioMinuto === undefined || fimMinuto === undefined || inicioMinuto >= fimMinuto
      ? []
      : [{ inicioMinuto, fimMinuto }];
  });
  return trechos.length === valor.length
    ? trechos.sort((a, b) => a.inicioMinuto - b.inicioMinuto)
    : undefined;
}

/** Recebe os trechos ordenados por início; tocar na borda não é sobreposição. */
function haSobreposicao(trechos: readonly Trecho[]): boolean {
  return trechos.some((t, i) => i > 0 && t.inicioMinuto < trechos[i - 1]!.fimMinuto);
}

export const MENSAGEM_INTERVALOS_SOBREPOSTOS = 'Os intervalos não podem se sobrepor.';
export const MENSAGEM_INTERVALO_FORA = 'Todo intervalo precisa estar dentro das faixas do dia.';

export type EntradaDoDia = { [lista in keyof DiaDeTrabalho]: unknown };

/** Intervalo cabe numa faixa ou na união das faixas contíguas. */
function todosContidos(intervalos: readonly Trecho[], faixas: readonly Trecho[]): boolean {
  const blocos = unirContiguos(faixas);
  return intervalos.every((i) =>
    blocos.some((b) => b.inicioMinuto <= i.inicioMinuto && i.fimMinuto <= b.fimMinuto),
  );
}

/**
 * Aplica ao dia as listas enviadas (cada uma substitui a anterior; `[]` limpa) e valida o estado
 * resultante, devolvendo todos os problemas de uma vez.
 */
export function alterarDia(atual: DiaDeTrabalho, entrada: EntradaDoDia): DiaDeTrabalho {
  if (entrada.faixas === undefined && entrada.intervalos === undefined) {
    throw new DadosProfissionalInvalidosError([
      { campo: 'faixas', mensagem: 'Informe ao menos um campo para alterar.' },
    ]);
  }
  const erros: ErroCampoDominio[] = [];
  const ler = (campo: keyof DiaDeTrabalho): Trecho[] => {
    if (entrada[campo] === undefined) return atual[campo];
    const trechos = lerTrechos(entrada[campo]);
    if (!trechos) erros.push({ campo, mensagem: MENSAGEM_TRECHOS_INVALIDOS });
    return trechos ?? [];
  };
  const faixas = ler('faixas');
  const intervalos = ler('intervalos');
  // Com formato inválido não há estado resultante a conferir.
  if (erros.length === 0) {
    if (haSobreposicao(faixas)) {
      erros.push({ campo: 'faixas', mensagem: MENSAGEM_FAIXAS_SOBREPOSTAS });
    }
    if (haSobreposicao(intervalos)) {
      erros.push({ campo: 'intervalos', mensagem: MENSAGEM_INTERVALOS_SOBREPOSTOS });
    }
    if (!todosContidos(intervalos, faixas)) {
      const campo = entrada.intervalos === undefined ? 'faixas' : 'intervalos';
      erros.push({ campo, mensagem: MENSAGEM_INTERVALO_FORA });
    }
  }
  if (erros.length > 0) throw new DadosProfissionalInvalidosError(erros);
  return { faixas, intervalos };
}

export function mesmosTrechos(a: readonly Trecho[], b: readonly Trecho[]): boolean {
  return (
    a.length === b.length &&
    a.every((t, i) => t.inicioMinuto === b[i]!.inicioMinuto && t.fimMinuto === b[i]!.fimMinuto)
  );
}
