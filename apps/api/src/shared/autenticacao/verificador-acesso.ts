import type { DadosContaAutenticada } from './conta-autenticada.js';

/**
 * Porta da guarda global: valida o token de acesso (assinatura, prazo e sessão ainda ativa).
 * Devolve `undefined` para qualquer token inválido, sem dizer o motivo.
 */
export abstract class VerificadorAcesso {
  abstract verificar(tokenAcesso: string): Promise<DadosContaAutenticada | undefined>;
}
