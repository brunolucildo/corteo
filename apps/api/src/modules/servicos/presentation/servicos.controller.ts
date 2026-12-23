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
import {
  ESTADOS,
  lerFiltroId,
  lerListagem,
  TAMANHO_MAXIMO_BUSCA,
} from '../../../shared/listagem.js';
import { TAMANHO_PAGINA_MAXIMO, TAMANHO_PAGINA_PADRAO } from '../../../shared/paginacao.js';
import { AlterarServico } from '../application/alterar-servico.js';
import { ConsultarServico } from '../application/consultar-servico.js';
import { CriarServico } from '../application/criar-servico.js';
import { ListarServicos, ORDENACOES_SERVICO } from '../application/listar-servicos.js';
import { ServicoDto, ServicosDto, CriarServicoDto } from './servicos.dto.js';
import { AlterarServicoDto } from './servicos.dto.js';
import { traduzirErros } from './erros-http.js';

const MENSAGENS = {
  naoEncontrado: 'Serviço não encontrado.',
  nomeDuplicado: 'Já existe um serviço ativo com este nome.',
};

function paraDto<T extends { criadoEm: Date; atualizadoEm: Date }>(item: T) {
  return {
    ...item,
    criadoEm: item.criadoEm.toISOString(),
    atualizadoEm: item.atualizadoEm.toISOString(),
  };
}

@ApiTags('servicos')
@Controller('servicos')
export class ServicosController {
  constructor(
    private readonly criarServico: CriarServico,
    private readonly listarServicos: ListarServicos,
    private readonly consultarServico: ConsultarServico,
    private readonly alterarServico: AlterarServico,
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
    description: `Um de ${ORDENACOES_SERVICO.join(', ')}; com - inverte. Padrão nome.`,
  })
  @ApiQuery({ name: 'categoriaId', required: false, type: String, format: 'uuid' })
  @ApiOperation({ operationId: 'listarServicos', summary: 'Serviços ativos da barbearia' })
  @ApiOkResponse({ type: ServicosDto })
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
  ): Promise<ServicosDto> {
    res.setHeader('Cache-Control', 'no-store');
    const categoriaId = lerFiltroId(consulta, 'categoriaId');
    const pedido = {
      ...lerListagem(consulta, ORDENACOES_SERVICO),
      ...(categoriaId === undefined ? {} : { categoriaId }),
    };
    return traduzirErros(MENSAGENS, async () => {
      const pagina = await this.listarServicos.executar(vinculo.barbeariaId, pedido, vinculo.papel);
      return { ...pagina, itens: pagina.itens.map(paraDto) };
    });
  }

  @Papeis(...PAPEIS)
  @Get(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'consultarServico', summary: 'Consulta por identificador' })
  @ApiOkResponse({ type: ServicoDto })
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
  ): Promise<ServicoDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(MENSAGENS, async () =>
      paraDto(await this.consultarServico.executar(vinculo.barbeariaId, vinculo.papel, id)),
    );
  }

  @Papeis('administrador')
  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'criarServico', summary: 'Cadastra (administrador)' })
  @ApiCreatedResponse({ type: ServicoDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'Nome já usado.' })
  @ApiResponse({ status: 422, description: 'Só o intervalo de início é inválido.' })
  async criar(
    @Body() corpo: CriarServicoDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ServicoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const {
      categoriaId,
      nome,
      descricao,
      precoCentavos,
      duracaoMinutos,
      tempoAdicionalMinutos,
      intervaloInicioMinutos,
    } = objeto(corpo);
    const entrada = {
      categoriaId,
      nome,
      descricao,
      precoCentavos,
      duracaoMinutos,
      tempoAdicionalMinutos,
      intervaloInicioMinutos,
    };
    return traduzirErros(MENSAGENS, async () =>
      paraDto(await this.criarServico.executar(vinculo.barbeariaId, entrada)),
    );
  }

  @Papeis('administrador')
  @Patch(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'alterarServico',
    summary: 'Edita, ativa ou desativa (administrador)',
  })
  @ApiOkResponse({ type: ServicoDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'Nome já usado ou categoria inativa ao reativar.' })
  @ApiResponse({ status: 422, description: 'Só o intervalo de início é inválido.' })
  async alterar(
    @Param('id') id: string,
    @Body() corpo: AlterarServicoDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ServicoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const {
      categoriaId,
      nome,
      descricao,
      precoCentavos,
      duracaoMinutos,
      tempoAdicionalMinutos,
      intervaloInicioMinutos,
      ativo,
    } = objeto(corpo);
    const entrada = {
      categoriaId,
      nome,
      descricao,
      precoCentavos,
      duracaoMinutos,
      tempoAdicionalMinutos,
      intervaloInicioMinutos,
      ativo,
    };
    return traduzirErros(MENSAGENS, async () =>
      paraDto(await this.alterarServico.executar(vinculo.barbeariaId, id, entrada)),
    );
  }
}
