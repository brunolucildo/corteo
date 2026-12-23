import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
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
  PAPEIS,
  Papeis,
  VinculoAutenticado,
  type VinculoResolvido,
} from '../../../shared/autenticacao/index.js';
import { objeto } from '../../../shared/corpo-requisicao.js';
import { ESTADOS, lerListagem, TAMANHO_MAXIMO_BUSCA } from '../../../shared/listagem.js';
import { TAMANHO_PAGINA_MAXIMO, TAMANHO_PAGINA_PADRAO } from '../../../shared/paginacao.js';
import { AlterarCategoria } from '../application/alterar-categoria.js';
import { ConsultarCategoria } from '../application/consultar-categoria.js';
import { CriarCategoria } from '../application/criar-categoria.js';
import { ListarCategorias, ORDENACOES_CATEGORIA } from '../application/listar-categorias.js';
import { CategoriaDto, CategoriasDto, CriarCategoriaDto } from './categorias.dto.js';
import { AlterarCategoriaDto } from './categorias.dto.js';
import { traduzirErros } from './erros-http.js';

const MENSAGENS = {
  naoEncontrado: 'Categoria não encontrada.',
  nomeDuplicado: 'Já existe uma categoria ativa com este nome.',
};

function paraDto<T extends { criadoEm: Date; atualizadoEm: Date }>(item: T) {
  return {
    ...item,
    criadoEm: item.criadoEm.toISOString(),
    atualizadoEm: item.atualizadoEm.toISOString(),
  };
}

@ApiTags('categorias-servico')
@Controller('categorias-servico')
export class CategoriasServicoController {
  constructor(
    private readonly criarCategoria: CriarCategoria,
    private readonly listarCategorias: ListarCategorias,
    private readonly consultarCategoria: ConsultarCategoria,
    private readonly alterarCategoria: AlterarCategoria,
  ) {}

  @Papeis(...PAPEIS)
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
  @ApiQuery({
    name: 'busca',
    required: false,
    type: String,
    description: `Trecho do nome, sem diferenciar maiúsculas (até ${TAMANHO_MAXIMO_BUSCA}).`,
  })
  @ApiQuery({
    name: 'estado',
    required: false,
    enum: ESTADOS,
    description: 'Padrão ativos; os demais só para administrador.',
  })
  @ApiQuery({
    name: 'ordenar',
    required: false,
    type: String,
    description: `Um de ${ORDENACOES_CATEGORIA.join(', ')}; com - inverte. Padrão nome.`,
  })
  @ApiOperation({
    operationId: 'listarCategoriasDeServico',
    summary: 'Categorias ativas da barbearia',
  })
  @ApiOkResponse({ type: CategoriasDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou consulta inválida.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({
    status: 403,
    description: 'Sem vínculo ativo, ou filtro de inativos sem ser administrador.',
  })
  async listar(
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Query() consulta: Record<string, unknown>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CategoriasDto> {
    res.setHeader('Cache-Control', 'no-store');
    const pedido = lerListagem(consulta, ORDENACOES_CATEGORIA);
    return traduzirErros(MENSAGENS, async () => {
      const pagina = await this.listarCategorias.executar(
        vinculo.barbeariaId,
        pedido,
        vinculo.papel,
      );
      return { ...pagina, itens: pagina.itens.map(paraDto) };
    });
  }

  @Papeis(...PAPEIS)
  @Get(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'consultarCategoriaDeServico',
    summary: 'Consulta por identificador',
  })
  @ApiOkResponse({ type: CategoriaDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo nesta barbearia.' })
  @ApiResponse({
    status: 404,
    description: 'Inexistente nesta barbearia (ou inativo, para quem não é administrador).',
  })
  async consultar(
    @Param('id') id: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CategoriaDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(MENSAGENS, async () =>
      paraDto(await this.consultarCategoria.executar(vinculo.barbeariaId, vinculo.papel, id)),
    );
  }

  @Papeis('administrador')
  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'criarCategoriaDeServico', summary: 'Cadastra (administrador)' })
  @ApiCreatedResponse({ type: CategoriaDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'Nome já usado.' })
  async criar(
    @Body() corpo: CriarCategoriaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CategoriaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { nome } = objeto(corpo);
    const entrada = { nome };
    return traduzirErros(MENSAGENS, async () =>
      paraDto(await this.criarCategoria.executar(vinculo.barbeariaId, entrada)),
    );
  }

  @Papeis('administrador')
  @Patch(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'alterarCategoriaDeServico',
    summary: 'Edita, ativa ou desativa (administrador)',
  })
  @ApiOkResponse({ type: CategoriaDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'Nome já usado ou há serviços ativos na categoria.' })
  async alterar(
    @Param('id') id: string,
    @Body() corpo: AlterarCategoriaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CategoriaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { nome, ativa } = objeto(corpo);
    const entrada = { nome, ativa };
    return traduzirErros(MENSAGENS, async () =>
      paraDto(await this.alterarCategoria.executar(vinculo.barbeariaId, id, entrada)),
    );
  }
}
