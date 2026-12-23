import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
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
  PAPEIS,
  Papeis,
  VinculoAutenticado,
  type DadosContaAutenticada,
  type VinculoResolvido,
} from '../../../shared/autenticacao/index.js';
import { objeto, texto } from '../../../shared/corpo-requisicao.js';
import {
  ESTADOS,
  lerFiltroId,
  lerListagem,
  TAMANHO_MAXIMO_BUSCA,
} from '../../../shared/listagem.js';
import { TAMANHO_PAGINA_MAXIMO, TAMANHO_PAGINA_PADRAO } from '../../../shared/paginacao.js';
import { AssociarConta } from '../application/associar-conta.js';
import { AlterarProfissional } from '../application/alterar-profissional.js';
import { ConsultarProfissional } from '../application/consultar-profissional.js';
import { CriarProfissional } from '../application/criar-profissional.js';
import {
  ListarProfissionais,
  ORDENACOES_PROFISSIONAL,
} from '../application/listar-profissionais.js';
import { RemoverConta } from '../application/remover-conta.js';
import { traduzirErros } from './erros-http.js';
import {
  AlterarProfissionalDto,
  AssociarContaDto,
  CriarProfissionalDto,
  ProfissionaisDto,
  ProfissionalDto,
} from './profissionais.dto.js';

function paraDto<T extends { criadoEm: Date; atualizadoEm: Date }>(item: T) {
  return {
    ...item,
    criadoEm: item.criadoEm.toISOString(),
    atualizadoEm: item.atualizadoEm.toISOString(),
  };
}

@ApiTags('profissionais')
@Controller('profissionais')
export class ProfissionaisController {
  constructor(
    private readonly criarProfissional: CriarProfissional,
    private readonly listarProfissionais: ListarProfissionais,
    private readonly consultarProfissional: ConsultarProfissional,
    private readonly alterarProfissional: AlterarProfissional,
    private readonly associarConta: AssociarConta,
    private readonly removerConta: RemoverConta,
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
    description: `Um de ${ORDENACOES_PROFISSIONAL.join(', ')}; com - inverte. Padrão nomeExibicao.`,
  })
  @ApiQuery({ name: 'servicoId', required: false, type: String, format: 'uuid' })
  @ApiOperation({
    operationId: 'listarProfissionais',
    summary: 'Profissionais da barbearia',
  })
  @ApiOkResponse({ type: ProfissionaisDto })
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
  ): Promise<ProfissionaisDto> {
    res.setHeader('Cache-Control', 'no-store');
    const servicoId = lerFiltroId(consulta, 'servicoId');
    const pedido = {
      ...lerListagem(consulta, ORDENACOES_PROFISSIONAL),
      ...(servicoId === undefined ? {} : { servicoId }),
    };
    return traduzirErros(async () => {
      const pagina = await this.listarProfissionais.executar(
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
  @ApiOperation({ operationId: 'consultarProfissional', summary: 'Consulta por identificador' })
  @ApiOkResponse({ type: ProfissionalDto })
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
  ): Promise<ProfissionalDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(async () =>
      paraDto(await this.consultarProfissional.executar(vinculo.barbeariaId, vinculo.papel, id)),
    );
  }

  @Papeis('administrador')
  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'criarProfissional', summary: 'Cadastra (administrador)' })
  @ApiCreatedResponse({ type: ProfissionalDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  async criar(
    @Body() corpo: CriarProfissionalDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProfissionalDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { nomeExibicao, ativo, servicoIds } = objeto(corpo);
    const entrada = { nomeExibicao, ativo, servicoIds };
    return traduzirErros(async () =>
      paraDto(await this.criarProfissional.executar(vinculo.barbeariaId, entrada)),
    );
  }

  @Papeis('administrador')
  @Patch(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'alterarProfissional',
    summary: 'Edita, ativa ou desativa (administrador)',
  })
  @ApiOkResponse({ type: ProfissionalDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  async alterar(
    @Param('id') id: string,
    @Body() corpo: AlterarProfissionalDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProfissionalDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { nomeExibicao, ativo, servicoIds } = objeto(corpo);
    return traduzirErros(async () =>
      paraDto(
        await this.alterarProfissional.executar({
          barbeariaId: vinculo.barbeariaId,
          atorContaId: autenticada.contaId,
          id,
          entrada: { nomeExibicao, ativo, servicoIds },
        }),
      ),
    );
  }

  @Papeis('administrador')
  @Post(':id/conta')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'associarContaAoProfissional',
    summary: 'Associa uma conta existente e a torna barbeira (administrador)',
  })
  @ApiOkResponse({ type: ProfissionalDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({
    status: 400,
    description: 'Sem `X-Barbearia` válido, e-mail inválido ou sem conta.',
  })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Profissional inexistente nesta barbearia.' })
  @ApiResponse({
    status: 409,
    description: 'Conta ou profissional já associado, ou papel incompatível.',
  })
  @ApiResponse({ status: 429, description: 'Buscas demais por e-mail (`Retry-After`).' })
  async associar(
    @Param('id') id: string,
    @Body() corpo: AssociarContaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProfissionalDto> {
    res.setHeader('Cache-Control', 'no-store');
    const email = texto(objeto(corpo)['email']);
    return traduzirErros(async () =>
      paraDto(
        await this.associarConta.executar({
          barbeariaId: vinculo.barbeariaId,
          atorContaId: autenticada.contaId,
          id,
          email,
        }),
      ),
    );
  }

  @Papeis('administrador')
  @Delete(':id/conta')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'removerContaDoProfissional',
    summary: 'Remove a associação e desativa o vínculo de barbeiro (administrador)',
  })
  @ApiNoContentResponse({ description: 'Sem conta associada (também quando já não havia).' })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Profissional inexistente nesta barbearia.' })
  async remover(
    @Param('id') id: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    await traduzirErros(() =>
      this.removerConta.executar({
        barbeariaId: vinculo.barbeariaId,
        atorContaId: autenticada.contaId,
        id,
      }),
    );
  }
}
