import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CadastroDto {
  @ApiProperty({ maxLength: 120, example: 'Maria Ficticia' })
  nome!: string;

  @ApiProperty({ maxLength: 254, example: 'maria@exemplo.invalid' })
  email!: string;

  @ApiProperty({
    minLength: 8,
    maxLength: 128,
    description: 'Mínimo de 8 caracteres, com maiúscula, número e símbolo.',
  })
  senha!: string;

  @ApiProperty({ description: 'Versão dos termos de uso exibida e aceita (texto provisório).' })
  termosVersao!: string;

  @ApiProperty({ description: 'Versão da política de privacidade exibida e aceita.' })
  privacidadeVersao!: string;
}

export class ContaCadastradaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty()
  email!: string;
}

export class LoginDto {
  @ApiProperty({ maxLength: 254 })
  email!: string;

  @ApiProperty({ maxLength: 128 })
  senha!: string;

  @ApiPropertyOptional({
    enum: ['cookie', 'corpo'],
    default: 'cookie',
    description:
      '`cookie` (web): o refresh vai em cookie HttpOnly e exige `Origin` da web e `X-Corteo-Requisicao: web`. ' +
      '`corpo` (clientes não-web): o refresh volta no corpo, nunca em cookie.',
  })
  modo?: 'cookie' | 'corpo';
}

export class RenovarDto {
  @ApiPropertyOptional({
    description: 'Só no modo `corpo`. Sem este campo, o refresh vem do cookie (modo web).',
  })
  tokenRenovacao?: string;
}

export class SairDto {
  @ApiPropertyOptional({
    description: 'Só no modo `corpo`. Sem este campo, o refresh vem do cookie (modo web).',
  })
  tokenRenovacao?: string;
}

export class SessaoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Chrome em Windows', description: 'Rótulo grosso do agente.' })
  agente!: string;

  @ApiProperty({ format: 'date-time' })
  criadaEm!: string;

  @ApiProperty({ description: 'Verdadeiro para a sessão do token que fez a consulta.' })
  atual!: boolean;
}

export class SessoesDto {
  @ApiProperty({ type: [SessaoDto] })
  itens!: SessaoDto[];
}

export class SessaoRespostaDto {
  @ApiProperty({ description: 'JWT de acesso (15 minutos); mantenha só em memória.' })
  tokenAcesso!: string;

  @ApiProperty({ enum: ['Bearer'] })
  tipoToken!: 'Bearer';

  @ApiProperty({ format: 'date-time' })
  expiraEm!: string;

  @ApiProperty({ example: 900 })
  expiraEmSegundos!: number;

  @ApiPropertyOptional({ description: 'Só no modo `corpo`; no modo cookie nunca aparece aqui.' })
  tokenRenovacao?: string;
}

export class ContaAtualDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nome!: string;

  @ApiProperty()
  email!: string;
}

export class SolicitarRedefinicaoDto {
  @ApiProperty({ maxLength: 254, example: 'maria@exemplo.invalid' })
  email!: string;
}

export class SolicitacaoRedefinicaoRespostaDto {
  @ApiProperty({
    example: 'Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.',
    description: 'Mensagem fixa: idêntica exista ou não a conta.',
  })
  mensagem!: string;
}

export class ConfirmarRedefinicaoDto {
  @ApiProperty({
    description:
      'Token do link recebido por e-mail (43 caracteres, uso único, validade de 1 hora).',
  })
  token!: string;

  @ApiProperty({
    minLength: 8,
    maxLength: 128,
    description: 'Nova senha: mínimo de 8 caracteres, com maiúscula, número e símbolo.',
  })
  senha!: string;
}
