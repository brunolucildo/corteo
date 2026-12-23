import { SetMetadata } from '@nestjs/common';

export const CHAVE_ROTA_PUBLICA = 'corteo:rota-publica';

/** Libera a rota (ou o controller) da guarda global de autenticação, que nega por padrão. */
export const Publica = (): MethodDecorator & ClassDecorator =>
  SetMetadata(CHAVE_ROTA_PUBLICA, true);
