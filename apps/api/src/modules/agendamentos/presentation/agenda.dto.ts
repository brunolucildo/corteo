import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AgendamentoDto } from './agendamentos.dto.js';

export class EditarAgendamentoDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Não aceita "qualquer".' })
  profissionalId?: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: 20,
    uniqueItems: true,
    description: 'A lista final: os que já são itens mantêm o valor copiado.',
  })
  servicoIds?: string[];

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'ISO 8601 com fuso, em minuto inteiro.',
  })
  inicio?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 })
  observacoes?: string | null;
}

class TrechoDaAgendaDto {
  @ApiProperty({ example: '09:00', description: 'Hora local.' })
  inicio!: string;

  @ApiProperty({ example: '18:00', description: 'Hora local; aceita `24:00`.' })
  fim!: string;
}

class IndisponivelDto extends TrechoDaAgendaDto {
  @ApiProperty({ enum: ['intervalo', 'folga', 'ferias', 'ausencia', 'bloqueio'] })
  tipo!: 'intervalo' | 'folga' | 'ferias' | 'ausencia' | 'bloqueio';
}

class DiaDaAgendaDto {
  @ApiProperty({ format: 'date' })
  data!: string;

  @ApiProperty({ type: [TrechoDaAgendaDto], description: 'Jornada do dia.' })
  faixas!: TrechoDaAgendaDto[];

  @ApiProperty({ type: [IndisponivelDto], description: 'Sem motivo.' })
  indisponiveis!: IndisponivelDto[];
}

class ProfissionalDaAgendaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty()
  ativo!: boolean;

  @ApiProperty({ type: [DiaDaAgendaDto] })
  dias!: DiaDaAgendaDto[];
}

export class AgendaDto {
  @ApiProperty({ example: 'America/Sao_Paulo' })
  fuso!: string;

  @ApiProperty({ format: 'date' })
  hoje!: string;

  @ApiProperty({ format: 'date' })
  de!: string;

  @ApiProperty({ format: 'date' })
  ate!: string;

  @ApiProperty({ type: [ProfissionalDaAgendaDto] })
  profissionais!: ProfissionalDaAgendaDto[];

  @ApiProperty({
    type: [AgendamentoDto],
    description: 'De qualquer status, inclusive cancelados; sem observações e motivo.',
  })
  agendamentos!: AgendamentoDto[];
}

class TotalDoDiaDto {
  @ApiProperty({ format: 'date' })
  data!: string;

  @ApiProperty()
  total!: number;
}

export class ContagemPorDiaDto {
  @ApiProperty({ example: '2027-01' })
  mes!: string;

  @ApiProperty({ example: 'America/Sao_Paulo' })
  fuso!: string;

  @ApiProperty({ format: 'date' })
  hoje!: string;

  @ApiProperty({ type: [TotalDoDiaDto], description: 'Todos os dias do mês.' })
  dias!: TotalDoDiaDto[];
}

export class ProfissionalDisponivelDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;
}
