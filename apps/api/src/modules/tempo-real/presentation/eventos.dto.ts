import { ApiProperty } from '@nestjs/swagger';
import {
  MOTIVOS_DE_ENCERRAMENTO,
  TIPOS_DE_AGENDAMENTO,
  type MotivoEncerramento,
  type TipoDeAgendamento,
} from '../application/contrato.js';

class EventoTempoRealDto {
  @ApiProperty({ format: 'uuid', description: 'Identifica o evento.' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  instante!: string;
}

export class EventoDeAgendamentoDto extends EventoTempoRealDto {
  @ApiProperty({ enum: TIPOS_DE_AGENDAMENTO })
  tipo!: TipoDeAgendamento;

  @ApiProperty({ format: 'uuid' })
  agendamentoId!: string;

  @ApiProperty({ format: 'uuid' })
  profissionalId!: string;

  @ApiProperty({ format: 'date', description: 'Data local da barbearia.' })
  dataInicio!: string;

  @ApiProperty({ format: 'date', description: 'Inclusiva.' })
  dataFim!: string;
}

export class EventoDeDisponibilidadeDto extends EventoTempoRealDto {
  @ApiProperty({ enum: ['disponibilidade.alterada'] })
  tipo!: 'disponibilidade.alterada';

  @ApiProperty({ format: 'uuid' })
  profissionalId!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: '`null`: qualquer.' })
  dataInicio!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Inclusiva.' })
  dataFim!: string | null;
}

export class ConexaoAbertaDto extends EventoTempoRealDto {
  @ApiProperty({ enum: ['conexao.aberta'] })
  tipo!: 'conexao.aberta';
}

export class ConexaoEncerradaDto extends EventoTempoRealDto {
  @ApiProperty({ enum: ['conexao.encerrada'] })
  tipo!: 'conexao.encerrada';

  @ApiProperty({ enum: MOTIVOS_DE_ENCERRAMENTO })
  motivo!: MotivoEncerramento;
}
