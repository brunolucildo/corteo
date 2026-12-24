import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const TIPOS = ['ferias', 'ausencia'] as const;
type Tipo = (typeof TIPOS)[number];

export class CriarFolgaDto {
  @ApiProperty({ format: 'date', example: '2027-01-10' })
  data!: string;
}

export class CriarAusenciaDto {
  @ApiProperty({ enum: TIPOS })
  tipo!: Tipo;

  @ApiProperty({ format: 'date' })
  dataInicio!: string;

  @ApiProperty({ format: 'date', description: 'Inclusiva.' })
  dataFim!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 200,
    description: 'Obrigatório em `ausencia`. Não informe dados de saúde.',
  })
  motivo?: string | null;
}

export class CriarBloqueioDto {
  @ApiProperty({ format: 'date' })
  data!: string;

  @ApiProperty({ example: '14:00' })
  inicio!: string;

  @ApiProperty({ example: '15:00', description: 'Aceita `24:00`.' })
  fim!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 200,
    description: 'Não informe dados de saúde.',
  })
  motivo?: string | null;
}

export class AlterarFolgaDto {
  @ApiPropertyOptional({ format: 'date' })
  data?: string;
}

/** Só o enviado muda; `motivo: null` apaga. */
export class AlterarAusenciaDto {
  @ApiPropertyOptional({ enum: TIPOS })
  tipo?: Tipo;

  @ApiPropertyOptional({ format: 'date' })
  dataInicio?: string;

  @ApiPropertyOptional({ format: 'date' })
  dataFim?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  motivo?: string | null;
}

export class AlterarBloqueioDto {
  @ApiPropertyOptional({ format: 'date' })
  data?: string;

  @ApiPropertyOptional({ example: '14:00' })
  inicio?: string;

  @ApiPropertyOptional({ example: '15:00' })
  fim?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  motivo?: string | null;
}

class RegistroDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;

  @ApiProperty({ format: 'date-time' })
  atualizadoEm!: string;
}

export class FolgaDto extends RegistroDto {
  @ApiProperty({ format: 'date' })
  data!: string;
}

export class AusenciaDto extends RegistroDto {
  @ApiProperty({ enum: TIPOS })
  tipo!: Tipo;

  @ApiProperty({ format: 'date' })
  dataInicio!: string;

  @ApiProperty({ format: 'date' })
  dataFim!: string;

  @ApiProperty({ type: String, nullable: true })
  motivo!: string | null;
}

export class BloqueioDto extends RegistroDto {
  @ApiProperty({ format: 'date' })
  data!: string;

  @ApiProperty({ example: '14:00' })
  inicio!: string;

  @ApiProperty({ example: '15:00' })
  fim!: string;

  @ApiProperty({ type: String, nullable: true })
  motivo!: string | null;
}

export class AgendamentoNoAvisoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time', description: 'Em UTC.' })
  inicio!: string;

  @ApiProperty({ format: 'date', description: 'Data local da barbearia.' })
  data!: string;

  @ApiProperty({ example: '10:00', description: 'Hora local da barbearia.' })
  hora!: string;
}

const AFETADOS =
  'Agendados e confirmados que o registro cobre. Só aviso: nada é cancelado nem movido. Vazia: sem aviso.';

export class FolgaCriadaDto extends FolgaDto {
  @ApiProperty({ type: [AgendamentoNoAvisoDto], description: AFETADOS })
  agendamentosAfetados!: AgendamentoNoAvisoDto[];
}

export class AusenciaCriadaDto extends AusenciaDto {
  @ApiProperty({ type: [AgendamentoNoAvisoDto], description: AFETADOS })
  agendamentosAfetados!: AgendamentoNoAvisoDto[];
}

export class BloqueioCriadoDto extends BloqueioDto {
  @ApiProperty({ type: [AgendamentoNoAvisoDto], description: AFETADOS })
  agendamentosAfetados!: AgendamentoNoAvisoDto[];
}

class PaginaDto {
  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty()
  total!: number;
}

export class FolgasDto extends PaginaDto {
  @ApiProperty({ type: [FolgaDto] })
  itens!: FolgaDto[];
}

export class AusenciasDto extends PaginaDto {
  @ApiProperty({ type: [AusenciaDto] })
  itens!: AusenciaDto[];
}

export class BloqueiosDto extends PaginaDto {
  @ApiProperty({ type: [BloqueioDto] })
  itens!: BloqueioDto[];
}
