import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CriarCategoriaDto {
  @ApiProperty({ maxLength: 120, example: 'Cabelo' })
  nome!: string;
}

export class CategoriaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty()
  ativa!: boolean;

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;

  @ApiProperty({ format: 'date-time' })
  atualizadoEm!: string;
}

export class CategoriasDto {
  @ApiProperty({ type: [CategoriaDto] })
  itens!: CategoriaDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty({ description: 'Total de categorias do recorte, em todas as páginas.' })
  total!: number;
}

export class AlterarCategoriaDto {
  @ApiPropertyOptional({ maxLength: 120 })
  nome?: string;

  @ApiPropertyOptional({ description: 'Ativa ou desativa.' })
  ativa?: boolean;
}
