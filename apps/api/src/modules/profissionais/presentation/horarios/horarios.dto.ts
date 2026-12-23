import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class TrechoDto {
  @ApiProperty({ example: '09:00', description: 'Hora local `HH:MM`.' })
  inicio!: string;

  @ApiProperty({ example: '12:00', description: 'Hora local `HH:MM`; aceita `24:00`.' })
  fim!: string;
}

export class DiaDaJornadaDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 é domingo.' })
  diaSemana!: number;

  @ApiProperty({ type: [TrechoDto] })
  faixas!: TrechoDto[];

  @ApiProperty({ type: [TrechoDto] })
  intervalos!: TrechoDto[];
}

export class JornadaDto {
  @ApiProperty({ type: [DiaDaJornadaDto], description: 'Sempre os 7 dias.' })
  dias!: DiaDaJornadaDto[];
}

/** Cada lista enviada substitui a do dia; `[]` limpa. */
export class AlterarDiaDto {
  @ApiPropertyOptional({ type: [TrechoDto], maxItems: 10 })
  faixas?: TrechoDto[];

  @ApiPropertyOptional({
    type: [TrechoDto],
    maxItems: 10,
    description: 'Contidos nas faixas do dia.',
  })
  intervalos?: TrechoDto[];
}

export class JanelaDto {
  @ApiProperty({ example: '09:00', description: 'Hora local no fuso da barbearia.' })
  inicio!: string;

  @ApiProperty({ example: '12:00' })
  fim!: string;

  @ApiProperty({ format: 'date-time', description: 'Instante em UTC.' })
  inicioEm!: string;

  @ApiProperty({ format: 'date-time' })
  fimEm!: string;
}

export class DiaDisponivelDto {
  @ApiProperty({ format: 'date' })
  data!: string;

  @ApiProperty({ type: [JanelaDto] })
  janelas!: JanelaDto[];
}

export class DisponibilidadeDto {
  @ApiProperty({ example: 'America/Sao_Paulo' })
  fuso!: string;

  @ApiProperty({ type: [DiaDisponivelDto] })
  dias!: DiaDisponivelDto[];
}
