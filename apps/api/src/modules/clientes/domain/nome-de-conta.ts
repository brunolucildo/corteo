import { TAMANHO_MAXIMO_NOME } from '../../../shared/texto.js';

const ESPACOS_E_CONTROLES = /[\s\p{Cc}]+/gu;

/**
 * Nome copiado da conta no cadastro automático: saneia em vez de recusar, para o cadastro não falhar.
 * A migration 0013 e a CLI `cliente:reconciliar` aplicam a mesma regra em SQL. O formulário de cliente
 * continua recusando controles (`normalizarNome`). `undefined` se não sobrar nada.
 */
export function sanearNomeDeConta(nome: string): string | undefined {
  const limpo = nome.normalize('NFC').replace(ESPACOS_E_CONTROLES, ' ').trim();
  // Corta por caractere (code point), como o `left` do PostgreSQL.
  return [...limpo].slice(0, TAMANHO_MAXIMO_NOME).join('').trim() || undefined;
}
