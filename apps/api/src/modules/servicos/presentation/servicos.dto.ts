import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CriarServicoDto {
  @ApiProperty({ format: 'uuid' })
  categoriaId!: string;

  @ApiProperty({ maxLength: 120, example: 'Corte' })
  nome!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  descricao?: string | null;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: 10_000_000, example: 4500 })
  precoCentavos!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1440, example: 30 })
  duracaoMinutos!: number;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: 1440, example: 5 })
  tempoAdicionalMinutos!: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 1440,
    default: 15,
    description: 'De quantos em quantos minutos os inícios são oferecidos.',
  })
  intervaloInicioMinutos?: number;
}

export class CategoriaDoServicoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;
}

export class ServicoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty({ type: String, nullable: true })
  descricao!: string | null;

  @ApiProperty({ type: CategoriaDoServicoDto })
  categoria!: CategoriaDoServicoDto;

  @ApiProperty({ type: 'integer', description: 'Preço em centavos de real.' })
  precoCentavos!: number;

  @ApiProperty({ type: 'integer' })
  duracaoMinutos!: number;

  @ApiProperty({ type: 'integer' })
  tempoAdicionalMinutos!: number;

  @ApiProperty({ type: 'integer' })
  intervaloInicioMinutos!: number;

  @ApiProperty()
  ativo!: boolean;

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;

  @ApiProperty({ format: 'date-time', description: 'Data da última alteração.' })
  atualizadoEm!: string;
}

export class ServicosDto {
  @ApiProperty({ type: [ServicoDto] })
  itens!: ServicoDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty({ description: 'Total de serviços do recorte, em todas as páginas.' })
  total!: number;
}

/** Só os campos enviados são alterados; `null` vale apenas para `descricao` (apaga). */
export class AlterarServicoDto {
  @ApiPropertyOptional({ description: 'Ativa ou desativa.' })
  ativo?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  categoriaId?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  nome?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  descricao?: string | null;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 10_000_000 })
  precoCentavos?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 1440 })
  duracaoMinutos?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 1440 })
  tempoAdicionalMinutos?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 1440 })
  intervaloInicioMinutos?: number;
}
