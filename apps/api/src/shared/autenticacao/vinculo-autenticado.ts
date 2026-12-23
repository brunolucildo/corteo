import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { VinculoResolvido } from './resolvedor-vinculo.js';

export const CHAVE_REQUISICAO_VINCULO = 'vinculoAutenticado';

/** Parâmetro de rota: devolve o vínculo validado pela `GuardaBarbearia`. */
export const VinculoAutenticado = createParamDecorator(
  (_dados: unknown, contexto: ExecutionContext): VinculoResolvido => {
    const req = contexto
      .switchToHttp()
      .getRequest<{ [CHAVE_REQUISICAO_VINCULO]?: VinculoResolvido }>();
    const vinculo = req[CHAVE_REQUISICAO_VINCULO];
    if (!vinculo) throw new Error('rota_sem_guarda_de_barbearia');
    return vinculo;
  },
);
