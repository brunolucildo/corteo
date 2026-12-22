import { Controller, Get } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Publica } from '../shared/autenticacao/index.js';
import { ProblemaSaudeDto, RespostaSaudeDto } from './saude.dto.js';
import { VerificadorSaude, type RespostaSaude } from './verificador-saude.js';

@Publica()
@ApiTags('saude')
@ApiExtraModels(ProblemaSaudeDto)
@Controller('saude')
export class SaudeController {
  constructor(private readonly verificador: VerificadorSaude) {}

  @Get()
  @ApiOperation({ operationId: 'obterSaude', summary: 'Estado da API e do banco' })
  @ApiOkResponse({ type: RespostaSaudeDto, description: 'API e banco disponíveis.' })
  @ApiResponse({
    status: 503,
    content: {
      'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemaSaudeDto' } },
    },
    description: 'Banco indisponível (problem+json com `componentes`).',
  })
  obter(): Promise<RespostaSaude> {
    return this.verificador.verificar();
  }
}
