import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PAPEIS, type Papel } from '../../../shared/autenticacao/index.js';

export class AcessoDto {
  @ApiProperty({ format: 'uuid', description: 'Identificador do vínculo.' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty({ enum: PAPEIS })
  papel!: Papel;

  @ApiProperty()
  ativo!: boolean;

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;
}

export class AlterarAcessoDto {
  @ApiPropertyOptional({ description: 'Ativa ou desativa o acesso.' })
  ativo?: boolean;

  @ApiPropertyOptional({ enum: PAPEIS })
  papel?: Papel;
}

export class DetalhesAuditoriaDto {
  @ApiPropertyOptional({ enum: PAPEIS })
  papelAnterior?: string;

  @ApiPropertyOptional({ enum: PAPEIS })
  papelNovo?: string;
}

export class RegistroAuditoriaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'vinculo.desativado' })
  acao!: string;

  @ApiProperty({ enum: ['conta', 'cli'] })
  atorTipo!: 'conta' | 'cli';

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Nulo quando o ator é a CLI.',
  })
  atorContaId!: string | null;

  @ApiProperty({ example: 'vinculo' })
  alvoTipo!: string;

  @ApiProperty({ format: 'uuid' })
  alvoId!: string;

  @ApiProperty({ type: DetalhesAuditoriaDto, nullable: true })
  detalhes!: DetalhesAuditoriaDto | null;

  @ApiProperty({ format: 'date-time' })
  ocorridaEm!: string;
}

export class AuditoriaAcessoDto {
  @ApiProperty({ type: [RegistroAuditoriaDto] })
  itens!: RegistroAuditoriaDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty()
  total!: number;
}

export class AcessosDto {
  @ApiProperty({ type: [AcessoDto] })
  itens!: AcessoDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty({ description: 'Total de vínculos da barbearia, em todas as páginas.' })
  total!: number;
}
