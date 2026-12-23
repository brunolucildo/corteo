import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CriarProfissionalDto {
  @ApiProperty({ maxLength: 120, example: 'Barbeiro Exemplo' })
  nomeExibicao!: string;

  @ApiPropertyOptional({ description: 'Padrão: ativo.' })
  ativo?: boolean;

  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: 200 })
  servicoIds?: string[];
}

/** Só os campos enviados são alterados. */
export class AlterarProfissionalDto {
  @ApiPropertyOptional({ maxLength: 120 })
  nomeExibicao?: string;

  @ApiPropertyOptional({ description: 'Ativa ou desativa.' })
  ativo?: boolean;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: 200,
    description: 'Substitui a lista de serviços executados.',
  })
  servicoIds?: string[];
}

export class AssociarContaDto {
  @ApiProperty({ format: 'email', description: 'E-mail de uma conta já cadastrada.' })
  email!: string;
}

export class ServicoExecutadoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty()
  ativo!: boolean;
}

export class ProfissionalDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nomeExibicao!: string;

  @ApiProperty()
  ativo!: boolean;

  @ApiProperty({ type: [ServicoExecutadoDto] })
  servicos!: ServicoExecutadoDto[];

  @ApiPropertyOptional({ description: 'Só para o administrador.' })
  contaAssociada?: boolean;

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;

  @ApiProperty({ format: 'date-time', description: 'Data da última alteração.' })
  atualizadoEm!: string;
}

export class ProfissionaisDto {
  @ApiProperty({ type: [ProfissionalDto] })
  itens!: ProfissionalDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty({ description: 'Total de profissionais do recorte, em todas as páginas.' })
  total!: number;
}
