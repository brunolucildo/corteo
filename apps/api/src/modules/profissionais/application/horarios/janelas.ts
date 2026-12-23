import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import {
  calcularDisponibilidadeConfigurada,
  type Janela,
} from '../../domain/horarios/disponibilidade.js';
import type { ExcecoesNoPeriodo } from './portas-excecoes.js';
import type { RepositorioJornada } from './portas.js';

/** Janelas de cada data pedida (em ordem, sem buracos entre a primeira e a última). */
export async function lerJanelas(
  tx: TransacaoBanco,
  jornadas: RepositorioJornada,
  excecoes: ExcecoesNoPeriodo,
  barbeariaId: string,
  profissionalId: string,
  datas: readonly string[],
  fuso: string,
): Promise<{ data: string; janelas: Janela[] }[]> {
  const jornada = await jornadas.ler(tx, barbeariaId, profissionalId);
  const doPeriodo = await excecoes.ler(tx, barbeariaId, profissionalId, datas[0]!, datas.at(-1)!);
  const regras = { ...jornada, ...doPeriodo };
  return datas.map((data) => ({
    data,
    janelas: calcularDisponibilidadeConfigurada(regras, data, fuso),
  }));
}
