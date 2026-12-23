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
  ContaAutenticada,
  Papeis,
  VinculoAutenticado,
  type DadosContaAutenticada,
  type VinculoResolvido,
} from '../../../shared/autenticacao/index.js';
import { objeto } from '../../../shared/corpo-requisicao.js';
import { ESTADOS, lerListagem, TAMANHO_MAXIMO_BUSCA } from '../../../shared/listagem.js';
import { TAMANHO_PAGINA_MAXIMO, TAMANHO_PAGINA_PADRAO } from '../../../shared/paginacao.js';
import { AlterarCliente } from '../application/alterar-cliente.js';
import { ConsultarCliente } from '../application/consultar-cliente.js';
import { CriarCliente } from '../application/criar-cliente.js';
import { ListarClientes, ORDENACOES_CLIENTE } from '../application/listar-clientes.js';
import {
  AlterarClienteDto,
  ClienteDetalhadoDto,
  ClienteDto,
  ClientesDto,
  CriarClienteDto,
} from './clientes.dto.js';
import { traduzirErros } from './erros-http.js';

function paraDto<T extends { criadoEm: Date; atualizadoEm: Date }>(item: T) {
  return {
    ...item,
    criadoEm: item.criadoEm.toISOString(),
    atualizadoEm: item.atualizadoEm.toISOString(),
  };
}

/** Só os campos editáveis; `contaId` e o que mais vier são ignorados. */
function lerEntrada(corpo: unknown) {
  const { nome, telefone, email, cpf, dataNascimento, ativo } = objeto(corpo);
  return { nome, telefone, email, cpf, dataNascimento, ativo };
}

@ApiTags('clientes')
@Controller('clientes')
export class ClientesController {
  constructor(
    private readonly criarCliente: CriarCliente,
    private readonly listarClientes: ListarClientes,
    private readonly consultarCliente: ConsultarCliente,
    private readonly alterarCliente: AlterarCliente,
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
  @ApiQuery({
    name: 'busca',
    required: false,
    type: String,
    description: `Trecho do nome, e-mail ou telefone (até ${TAMANHO_MAXIMO_BUSCA}); não busca CPF.`,
  })
  @ApiQuery({ name: 'estado', required: false, enum: ESTADOS, description: 'Padrão ativos.' })
  @ApiQuery({
    name: 'ordenar',
    required: false,
    type: String,
    description: `Um de ${ORDENACOES_CLIENTE.join(', ')}; com - inverte. Padrão nome.`,
  })
  @ApiOperation({ operationId: 'listarClientes', summary: 'Clientes (administrador)' })
  @ApiOkResponse({ type: ClientesDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou consulta inválida.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  async listar(
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Query() consulta: Record<string, unknown>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ClientesDto> {
    res.setHeader('Cache-Control', 'no-store');
    const pedido = lerListagem(consulta, ORDENACOES_CLIENTE);
    const pagina = await this.listarClientes.executar(vinculo.barbeariaId, pedido);
    return { ...pagina, itens: pagina.itens.map(paraDto) };
  }

  @Papeis('administrador')
  @Get(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'consultarCliente', summary: 'Detalhe com CPF (administrador)' })
  @ApiOkResponse({ type: ClienteDetalhadoDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  async consultar(
    @Param('id') id: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ClienteDetalhadoDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(async () =>
      paraDto(await this.consultarCliente.executar(vinculo.barbeariaId, id)),
    );
  }

  @Papeis('administrador')
  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'criarCliente', summary: 'Cadastra (administrador)' })
  @ApiCreatedResponse({ type: ClienteDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'CPF já cadastrado nesta barbearia.' })
  async criar(
    @Body() corpo: CriarClienteDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ClienteDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(async () =>
      paraDto(
        await this.criarCliente.executar({
          barbeariaId: vinculo.barbeariaId,
          atorContaId: autenticada.contaId,
          entrada: lerEntrada(corpo),
        }),
      ),
    );
  }

  @Papeis('administrador')
  @Patch(':id')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({
    operationId: 'alterarCliente',
    summary: 'Edita, ativa ou desativa (administrador)',
  })
  @ApiOkResponse({ type: ClienteDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo de administrador nesta barbearia.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'CPF já cadastrado nesta barbearia.' })
  async alterar(
    @Param('id') id: string,
    @Body() corpo: AlterarClienteDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ClienteDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(async () =>
      paraDto(
        await this.alterarCliente.executar({
          barbeariaId: vinculo.barbeariaId,
          atorContaId: autenticada.contaId,
          id,
          entrada: lerEntrada(corpo),
        }),
      ),
    );
  }
}
