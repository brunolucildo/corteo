import type { ErroDeCampo } from './erros.js';

/** O campo da recusa: sem ele o cliente só sabe dizer "confira os dados". */
export const noCampo = (campo: string, mensagem: string): [string, ErroDeCampo[]] => [
  mensagem,
  [{ campo, mensagem }],
];

/** Textos públicos das recusas, iguais na criação e na consulta. */
export const INDISPONIVEL = 'Cliente, profissional ou serviço indisponível.';
export const NAO_EXECUTA = 'O profissional não executa todos os serviços escolhidos.';
export const NINGUEM_EXECUTA = 'Nenhum profissional executa todos os serviços escolhidos.';
/** Uma só mensagem para jornada, folga, ausência e bloqueio: a causa não é revelada. */
export const FORA_DO_HORARIO = 'O profissional não atende neste horário.';
export const NINGUEM_ATENDE = 'Nenhum profissional atende neste horário.';
export const NO_PASSADO = 'O horário precisa ser no futuro.';
export const DATA_NO_PASSADO = 'A data não pode estar no passado.';
export const CHAVE_REUTILIZADA = 'Esta Idempotency-Key já foi usada com outro conteúdo.';
