import { ApiProperty } from '@nestjs/swagger';

/** Contratos HTTP da saúde (fonte do OpenAPI e, portanto, do cliente tipado da web). */
export class ComponentesSaudeDto {
  @ApiProperty({ enum: ['ok'] })
  api!: 'ok';

  @ApiProperty({ enum: ['ok'] })
  banco!: 'ok';
}

export class RespostaSaudeDto {
  @ApiProperty({ enum: ['ok'] })
  estado!: 'ok';

  @ApiProperty({ type: ComponentesSaudeDto })
  componentes!: ComponentesSaudeDto;
}

export class ComponentesIndisponiveisDto {
  @ApiProperty({ enum: ['ok'] })
  api!: 'ok';

  @ApiProperty({ enum: ['indisponivel'] })
  banco!: 'indisponivel';
}

/** Corpo `application/problem+json` do 503 da saúde. */
export class ProblemaSaudeDto {
  @ApiProperty({ example: 'about:blank' })
  type!: string;

  @ApiProperty({ example: 'Service Unavailable' })
  title!: string;

  @ApiProperty({ enum: [503] })
  status!: 503;

  @ApiProperty({ example: 'Serviço indisponível.' })
  detail!: string;

  @ApiProperty({ example: '/v1/saude' })
  instance!: string;

  @ApiProperty({ description: 'Identificador de correlação da requisição.' })
  correlationId!: string;

  @ApiProperty({ type: ComponentesIndisponiveisDto })
  componentes!: ComponentesIndisponiveisDto;
}
