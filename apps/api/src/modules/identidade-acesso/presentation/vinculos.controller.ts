import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { BarbeariaNaoEncontradaError } from '../../../nucleo/barbearia/application/erros.js';
import {
  ContaAutenticada,
  SemBarbearia,
  type DadosContaAutenticada,
} from '../../../shared/autenticacao/index.js';
import {
  LimiteExcedidoError,
  LimiteExcedidoException,
} from '../../../shared/limite-requisicoes.js';
import { RequisicaoInvalidaException } from '../../../shared/requisicao-invalida.js';
import { ConsultarVinculosAtivos } from '../application/consultar-vinculos-ativos.js';
import { EntrarPorCodigo } from '../application/entrar-por-codigo.js';
import { CodigoEntradaAusenteError, VinculoJaExisteError } from '../application/erros.js';
import { objeto, texto } from '../../../shared/corpo-requisicao.js';
import { EntrarPorCodigoDto, VinculoDto, VinculosDto } from './vinculos.dto.js';

export const MENSAGEM_BARBEARIA_NAO_ENCONTRADA = 'Barbearia não encontrada.';
export const MENSAGEM_VINCULO_JA_EXISTE =
  'Esta conta já tem vínculo com esta barbearia. Se não consegue acessar, fale com o administrador.';

@ApiTags('vinculos')
@Controller('vinculos')
export class VinculosController {
  constructor(
    private readonly consultarVinculos: ConsultarVinculosAtivos,
    private readonly entrarPorCodigo: EntrarPorCodigo,
  ) {}

  @SemBarbearia()
  @Get()
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'listarVinculos', summary: 'Vínculos ativos da própria conta' })
  @ApiOkResponse({ type: VinculosDto })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  async listar(
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VinculosDto> {
    res.setHeader('Cache-Control', 'no-store');
    return { itens: await this.consultarVinculos.executar(autenticada.contaId) };
  }

  @SemBarbearia()
  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'entrarPorCodigo', summary: 'Entra numa barbearia como cliente' })
  @ApiCreatedResponse({ type: VinculoDto })
  @ApiResponse({ status: 400, description: 'Código ausente (`erros` por campo).' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 404, description: 'Código inválido ou barbearia inativa (indistintos).' })
  @ApiResponse({ status: 409, description: 'A conta já tem vínculo com a barbearia.' })
  @ApiResponse({
    status: 429,
    description: 'Limite de 5 tentativas sem sucesso em 15 min por conta; veja `Retry-After`.',
  })
  async entrar(
    @Body() corpo: EntrarPorCodigoDto,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VinculoDto> {
    res.setHeader('Cache-Control', 'no-store');
    try {
      return await this.entrarPorCodigo.executar(
        autenticada.contaId,
        texto(objeto(corpo)['codigo']),
      );
    } catch (erro) {
      if (erro instanceof CodigoEntradaAusenteError) {
        throw new RequisicaoInvalidaException([
          { campo: 'codigo', mensagem: 'Informe o código da barbearia.' },
        ]);
      }
      if (erro instanceof BarbeariaNaoEncontradaError) {
        throw new NotFoundException(MENSAGEM_BARBEARIA_NAO_ENCONTRADA);
      }
      if (erro instanceof VinculoJaExisteError) {
        throw new ConflictException(MENSAGEM_VINCULO_JA_EXISTE);
      }
      if (erro instanceof LimiteExcedidoError) {
        throw new LimiteExcedidoException(erro.retentarEmSegundos);
      }
      throw erro;
    }
  }
}
