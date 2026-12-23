import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const OPCIONAL = 'Opcional; vazio ou nulo fica sem valor.';

export class CriarClienteDto {
  @ApiProperty({ maxLength: 120, example: 'Cliente Exemplo' })
  nome!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: `Com DDD, ou com + e o código do país. ${OPCIONAL}`,
  })
  telefone?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: `E-mail de contato. ${OPCIONAL}`,
  })
  email?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: `Com ou sem pontuação. ${OPCIONAL}`,
  })
  cpf?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true, description: OPCIONAL })
  dataNascimento?: string | null;

  @ApiPropertyOptional({ description: 'Padrão: ativo.' })
  ativo?: boolean;
}

/** Só os campos enviados são alterados. */
export class AlterarClienteDto {
  @ApiPropertyOptional({ maxLength: 120 })
  nome?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: OPCIONAL })
  telefone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: OPCIONAL })
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: OPCIONAL })
  cpf?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true, description: OPCIONAL })
  dataNascimento?: string | null;

  @ApiPropertyOptional({ description: 'Ativa ou desativa.' })
  ativo?: boolean;
}

class ClienteBaseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Em E.164.' })
  telefone!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty()
  ativo!: boolean;

  @ApiProperty({ description: 'Há uma conta ligada a este cadastro.' })
  temConta!: boolean;

  @ApiProperty({ format: 'date-time' })
  criadoEm!: string;

  @ApiProperty({ format: 'date-time', description: 'Data da última alteração.' })
  atualizadoEm!: string;
}

export class ClienteDto extends ClienteBaseDto {
  @ApiProperty({ type: String, nullable: true, example: '***.***.***-00' })
  cpfMascarado!: string | null;
}

export class ClienteDetalhadoDto extends ClienteBaseDto {
  @ApiProperty({ type: String, nullable: true, description: '11 dígitos.' })
  cpf!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dataNascimento!: string | null;
}

export class ClientesDto {
  @ApiProperty({ type: [ClienteDto] })
  itens!: ClienteDto[];

  @ApiProperty({ example: 1 })
  pagina!: number;

  @ApiProperty({ example: 20 })
  tamanho!: number;

  @ApiProperty({ description: 'Total de clientes do recorte, em todas as páginas.' })
  total!: number;
}
