import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CABECALHO_BARBEARIA } from '../../../../shared/autenticacao/index.js';

/** Documentação comum às rotas de horários. */
export function RotaDeHorario(operationId: string, summary: string) {
  return applyDecorators(
    ApiBearerAuth(),
    ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' }),
    ApiOperation({ operationId, summary }),
    ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' }),
    ApiResponse({ status: 401, description: 'Sem token de acesso válido.' }),
    ApiResponse({ status: 403, description: 'Sem vínculo ativo com o papel exigido.' }),
    ApiResponse({ status: 404, description: 'Profissional ou registro inexistente.' }),
  );
}
