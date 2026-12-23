import { SetMetadata } from '@nestjs/common';
import type { Papel } from './papel.js';

export const CHAVE_ROTA_SEM_BARBEARIA = 'corteo:rota-sem-barbearia';
export const CHAVE_PAPEIS = 'corteo:papeis';

/** Rota autenticada que não exige `X-Barbearia` (autenticação e dados da própria conta). */
export const SemBarbearia = (): MethodDecorator & ClassDecorator =>
  SetMetadata(CHAVE_ROTA_SEM_BARBEARIA, true);

/** Rota de negócio: exige `X-Barbearia` e vínculo ativo com um dos papéis informados. */
export const Papeis = (...papeis: [Papel, ...Papel[]]): MethodDecorator & ClassDecorator =>
  SetMetadata(CHAVE_PAPEIS, papeis);
