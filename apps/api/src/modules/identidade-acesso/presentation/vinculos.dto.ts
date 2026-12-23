import { ApiProperty } from '@nestjs/swagger';
import { PAPEIS, type Papel } from '../../../shared/autenticacao/index.js';

export class EntrarPorCodigoDto {
  @ApiProperty({ maxLength: 8, description: 'Código de entrada da barbearia.' })
  codigo!: string;
}

export class VinculoDto {
  @ApiProperty({ format: 'uuid', description: 'Valor a enviar em `X-Barbearia`.' })
  barbeariaId!: string;

  @ApiProperty()
  barbeariaNome!: string;

  @ApiProperty({ enum: PAPEIS })
  papel!: Papel;
}

export class VinculosDto {
  @ApiProperty({ type: [VinculoDto] })
  itens!: VinculoDto[];
}
