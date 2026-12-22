import { randomInt } from 'node:crypto';
import { CodigoEntradaInvalidoError } from './erros.js';

/** Dígitos 2-9 e letras A-Z sem I, L e O: nenhum símbolo ambíguo (0/O, 1/I/L), sempre em caixa alta. */
export const ALFABETO_CODIGO_ENTRADA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const TAMANHO_CODIGO_ENTRADA = 8;

/** Mesmo formato do CHECK `barbearia_codigo_entrada_formato` no banco. */
const FORMATO = new RegExp(`^[${ALFABETO_CODIGO_ENTRADA}]{${TAMANHO_CODIGO_ENTRADA}}$`);

/** Gera um código por fonte criptográfica (`crypto.randomInt`, sem viés de módulo). */
export function gerarCodigoEntrada(): string {
  let codigo = '';
  for (let i = 0; i < TAMANHO_CODIGO_ENTRADA; i += 1) {
    codigo += ALFABETO_CODIGO_ENTRADA.charAt(randomInt(ALFABETO_CODIGO_ENTRADA.length));
  }
  return codigo;
}

/** Aceita caixa baixa e espaços nas pontas (digitação); devolve o código canônico ou recusa. */
export function normalizarCodigoEntrada(texto: string): string {
  const codigo = texto.trim().toUpperCase();
  if (!FORMATO.test(codigo)) throw new CodigoEntradaInvalidoError();
  return codigo;
}
