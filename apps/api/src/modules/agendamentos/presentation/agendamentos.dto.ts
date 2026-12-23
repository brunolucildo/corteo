import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const STATUS = [
  'agendado',
  'confirmado',
  'em_atendimento',
  'concluido',
  'cancelado',
  'cliente_ausente',
];
const PAPEIS = ['cliente', 'barbeiro', 'administrador'];

export class CriarAgendamentoDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Obrigatório para o administrador. O cliente só agenda para si.',
  })
  clienteId?: string;

  @ApiProperty({
    description: 'Id do profissional, ou "qualquer" para o servidor escolher.',
  })
  profissionalId!: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: 20,
    uniqueItems: true,
  })
  servicoIds!: string[];

  @ApiProperty({
    format: 'date-time',
    example: '2027-01-11T10:00:00-03:00',
    description: 'ISO 8601 com fuso, em minuto inteiro.',
  })
  inicio!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 })
  observacoes?: string | null;
}

class ClienteDoAgendamentoDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Só para o administrador.' })
  id?: string;

  @ApiProperty()
  nome!: string;
}

class ProfissionalDoAgendamentoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;
}

class ItemDoAgendamentoDto {
  @ApiProperty({ format: 'uuid' })
  servicoId!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty({ description: 'Preço em centavos no momento da criação.' })
  precoCentavos!: number;

  @ApiProperty()
  duracaoMinutos!: number;

  @ApiProperty()
  tempoAdicionalMinutos!: number;
}

class MudancaDeStatusDto {
  @ApiProperty({ type: String, enum: STATUS, nullable: true })
  statusAnterior!: string | null;

  @ApiProperty({ enum: STATUS })
  statusNovo!: string;

  @ApiProperty({ format: 'date-time' })
  ocorridoEm!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Só para o administrador.' })
  atorContaId?: string;

  @ApiPropertyOptional({ enum: PAPEIS, description: 'Só para o administrador.' })
  atorPapel?: string;
}

export class AgendamentoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time', description: 'Em UTC.' })
  inicio!: string;

  @ApiProperty({ format: 'date-time', description: 'Em UTC, com o tempo adicional.' })
  fim!: string;

  @ApiProperty({ enum: STATUS })
  status!: string;

  @ApiProperty({ enum: ['administrador', 'cliente'] })
  origem!: string;

  @ApiProperty({ type: ClienteDoAgendamentoDto })
  cliente!: ClienteDoAgendamentoDto;

  @ApiProperty({ type: ProfissionalDoAgendamentoDto })
  profissional!: ProfissionalDoAgendamentoDto;

  @ApiProperty({ type: [ItemDoAgendamentoDto] })
  itens!: ItemDoAgendamentoDto[];

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;

  @ApiProperty({ format: 'date-time' })
  atualizadoEm!: string;
}

export class AgendamentoDetalhadoDto extends AgendamentoDto {
  @ApiProperty({ type: String, nullable: true })
  observacoes!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Só para o administrador.' })
  motivoCancelamento?: string | null;

  @ApiProperty({ type: [MudancaDeStatusDto] })
  historico!: MudancaDeStatusDto[];
}

export class AgendamentosDto {
  @ApiProperty({ type: [AgendamentoDto], description: 'Sem observações, motivo nem histórico.' })
  itens!: AgendamentoDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty({ description: 'Total do recorte, em todas as páginas.' })
  total!: number;
}

export class CancelarAgendamentoDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 200,
    description: 'Só o administrador informa e só ele lê.',
  })
  motivo?: string | null;
}

class InicioDisponivelDto {
  @ApiProperty({ format: 'date-time', description: 'Em UTC.' })
  inicio!: string;

  @ApiProperty({ example: '10:00', description: 'Hora local da barbearia.' })
  hora!: string;
}

export class HorariosDisponiveisDto {
  @ApiProperty({ format: 'date' })
  data!: string;

  @ApiProperty({ example: 'America/Sao_Paulo' })
  fuso!: string;

  @ApiProperty({ type: [InicioDisponivelDto] })
  inicios!: InicioDisponivelDto[];

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Só quando a data não tem início.',
  })
  proximoDiaDisponivel!: string | null;
}
