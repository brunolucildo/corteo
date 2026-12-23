import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CABECALHO_BARBEARIA,
  ContaAutenticada,
  MENSAGEM_SEM_ACESSO,
  PAPEIS,
  Papeis,
  VinculoAutenticado,
  type DadosContaAutenticada,
  type Papel,
  type VinculoResolvido,
} from '../../../shared/autenticacao/index.js';
import {
  lerPaginacao,
  TAMANHO_PAGINA_MAXIMO,
  TAMANHO_PAGINA_PADRAO,
} from '../../../shared/paginacao.js';
import {
  RequisicaoInvalidaException,
  type ErroCampo,
} from '../../../shared/requisicao-invalida.js';
import { AlterarAcesso } from '../application/alterar-acesso.js';
import {
  AcessoNaoEncontradoError,
  AtorSemPermissaoError,
  UltimoAdministradorError,
} from '../application/erros.js';
import { ListarAuditoriaAcesso } from '../application/listar-auditoria-acesso.js';
import { ListarAcessos } from '../application/listar-acessos.js';
import { AcessoDto, AcessosDto, AlterarAcessoDto, AuditoriaAcessoDto } from './acessos.dto.js';
import { objeto } from '../../../shared/corpo-requisicao.js';

export const MENSAGEM_ULTIMO_ADMINISTRADOR =
  'A barbearia precisa de pelo menos um administrador ativo. Promova outra pessoa antes de alterar este acesso.';

/** `{ ativo?, papel? }` com ao menos um dos dois; tipo errado é 400 (nada é convertido). */
function lerMudanca(corpo: unknown): { ativo?: boolean; papel?: Papel } {
  const { ativo, papel } = objeto(corpo);
  const erros: ErroCampo[] = [];
  const ehPapel = (valor: unknown): valor is Papel =>
    (PAPEIS as readonly unknown[]).includes(valor);
  if (ativo !== undefined && typeof ativo !== 'boolean') {
    erros.push({ campo: 'ativo', mensagem: 'Informe verdadeiro ou falso.' });
  }
  if (papel !== undefined && !ehPapel(papel)) {
    erros.push({ campo: 'papel', mensagem: `Papel deve ser um de: ${PAPEIS.join(', ')}.` });
  }
  if (ativo === undefined && papel === undefined) {
    erros.push({ campo: 'ativo', mensagem: 'Informe o estado ou o papel.' });
  }
  if (erros.length > 0) throw new RequisicaoInvalidaException(erros);
  return {
    ...(typeof ativo === 'boolean' ? { ativo } : {}),
    ...(ehPapel(papel) ? { papel } : {}),
  };
}

function paraDto<T extends { criadoEm: Date }>(
  acesso: T,
): Omit<T, 'criadoEm'> & { criadoEm: string } {
  return { ...acesso, criadoEm: acesso.criadoEm.toISOString() };
}

@ApiTags('acessos')
@Controller('acessos')
export class AcessosController {
  constructor(
    private readonly listarAcessos: ListarAcessos,
    private readonly alterarAcesso: AlterarAcesso,
    private readonly listarAuditoria: ListarAuditoriaAcesso,
  ) {}

  @Papeis('administrador')
  @Get()
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiQuery({ name: 'pagina', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'tamanho',
    required: false,
    type: Number,
    description: `Padrão ${TAMANHO_PAGINA_PADRAO}, máximo ${TAMANHO_PAGINA_MAXIMO}.`,
  })
  @ApiOperation({ operationId: 'listarAcessos', summary: 'Vínculos da barbearia (administrador)' })
  @ApiOkResponse({ type: AcessosDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou paginação inválida.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  async listar(
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Query() consulta: Record<string, unknown>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AcessosDto> {
    res.setHeader('Cache-Control', 'no-store');
    const pagina = await this.listarAcessos.executar(vinculo.barbeariaId, lerPaginacao(consulta));
    return {
      ...pagina,
      itens: pagina.itens.map(paraDto),
    };
  }

  @Papeis('administrador')
  @Get('auditoria')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiQuery({ name: 'pagina', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'tamanho',
    required: false,
    type: Number,
    description: `Padrão ${TAMANHO_PAGINA_PADRAO}, máximo ${TAMANHO_PAGINA_MAXIMO}.`,
  })
  @ApiOperation({
    operationId: 'listarAuditoriaDeAcesso',
    summary: 'Mudanças de acesso da barbearia, da mais nova para a mais antiga (administrador)',
  })
  @ApiOkResponse({ type: AuditoriaAcessoDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou paginação inválida.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  async auditoria(
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Query() consulta: Record<string, unknown>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuditoriaAcessoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const pagina = await this.listarAuditoria.executar(vinculo.barbeariaId, lerPaginacao(consulta));
    return {
      ...pagina,
      itens: pagina.itens.map((r) => ({ ...r, ocorridaEm: r.ocorridaEm.toISOString() })),
    };
  }

  @Papeis('administrador')
  @Patch(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'alterarAcesso', summary: 'Ativa, desativa ou altera o papel' })
  @ApiOkResponse({ type: AcessoDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou corpo inválido.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Acesso inexistente nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'É o último administrador ativo.' })
  async alterar(
    @Param('id') id: string,
    @Body() corpo: AlterarAcessoDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AcessoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const mudanca = lerMudanca(corpo);
    try {
      return paraDto(
        await this.alterarAcesso.executar({
          barbeariaId: vinculo.barbeariaId,
          ator: { vinculoId: vinculo.vinculoId, contaId: autenticada.contaId },
          alvoId: id,
          mudanca,
        }),
      );
    } catch (erro) {
      if (erro instanceof AtorSemPermissaoError) throw new ForbiddenException(MENSAGEM_SEM_ACESSO);
      if (erro instanceof AcessoNaoEncontradoError) {
        throw new NotFoundException('Acesso não encontrado.');
      }
      if (erro instanceof UltimoAdministradorError) {
        throw new ConflictException(MENSAGEM_ULTIMO_ADMINISTRADOR);
      }
      throw erro;
    }
  }
}
