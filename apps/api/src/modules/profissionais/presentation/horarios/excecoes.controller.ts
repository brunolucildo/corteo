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
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  Papeis,
  VinculoAutenticado,
  type VinculoResolvido,
} from '../../../../shared/autenticacao/index.js';
import { objeto } from '../../../../shared/corpo-requisicao.js';
import { TAMANHO_PAGINA_MAXIMO, TAMANHO_PAGINA_PADRAO } from '../../../../shared/paginacao.js';
import {
  GerirAusencias,
  GerirBloqueios,
  GerirFolgas,
  PERIODOS,
} from '../../application/horarios/excecoes.js';
import { lerConsultaDeExcecoes } from './consulta-excecoes.js';
import { traduzirErrosDeHorario } from './erros-http.js';
import {
  AlterarAusenciaDto,
  AlterarBloqueioDto,
  AlterarFolgaDto,
  AusenciaDto,
  AusenciasDto,
  BloqueioDto,
  BloqueiosDto,
  CriarAusenciaDto,
  CriarBloqueioDto,
  CriarFolgaDto,
  FolgaDto,
  FolgasDto,
  AusenciaCriadaDto,
  BloqueioCriadoDto,
  FolgaCriadaDto,
} from './excecoes.dto.js';
import { RotaDeHorario } from './marcacoes-horarios.js';

function paraDto<T extends { criadoEm: Date; atualizadoEm: Date }>(item: T) {
  return {
    ...item,
    criadoEm: item.criadoEm.toISOString(),
    atualizadoEm: item.atualizadoEm.toISOString(),
  };
}

function criadaParaDto<
  T extends { criadoEm: Date; atualizadoEm: Date; agendamentosAfetados: { inicio: Date }[] },
>(item: T) {
  return {
    ...paraDto(item),
    agendamentosAfetados: item.agendamentosAfetados.map(
      (afetado: T['agendamentosAfetados'][number]) => ({
        ...afetado,
        inicio: afetado.inicio.toISOString(),
      }),
    ),
  };
}

function paginaParaDto<T extends { criadoEm: Date; atualizadoEm: Date }>(pagina: {
  itens: T[];
  pagina: number;
  tamanho: number;
  total: number;
}) {
  return { ...pagina, itens: pagina.itens.map((item) => paraDto(item)) };
}

/** Documentação dos parâmetros de paginação das listas. */
function Paginada(): MethodDecorator {
  return (alvo, chave, descritor) => {
    ApiQuery({ name: 'pagina', required: false, type: Number, example: 1 })(alvo, chave, descritor);
    ApiQuery({
      name: 'tamanho',
      required: false,
      type: Number,
      description: `Padrão ${TAMANHO_PAGINA_PADRAO}, máximo ${TAMANHO_PAGINA_MAXIMO}.`,
    })(alvo, chave, descritor);
    ApiQuery({
      name: 'periodo',
      required: false,
      enum: PERIODOS,
      description: 'Padrão atuais (terminam hoje ou depois); os passados continuam legíveis.',
    })(alvo, chave, descritor);
  };
}

@ApiTags('horarios')
@Controller('profissionais/:id')
export class ExcecoesController {
  constructor(
    private readonly folgas: GerirFolgas,
    private readonly ausencias: GerirAusencias,
    private readonly bloqueios: GerirBloqueios,
  ) {}

  @Papeis('administrador')
  @Get('folgas')
  @RotaDeHorario('listarFolgas', 'Folgas do profissional (administrador)')
  @Paginada()
  @ApiOkResponse({ type: FolgasDto })
  async listarFolgas(
    @Param('id') id: string,
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FolgasDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      paginaParaDto(await this.folgas.listar(alvo, lerConsultaDeExcecoes(consulta))),
    );
  }

  @Papeis('administrador')
  @Post('folgas')
  @HttpCode(201)
  @RotaDeHorario('criarFolga', 'Cadastra uma folga (administrador)')
  @ApiCreatedResponse({ type: FolgaCriadaDto })
  @ApiResponse({ status: 409, description: 'Já há folga nesta data.' })
  async criarFolga(
    @Param('id') id: string,
    @Body() corpo: CriarFolgaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FolgaCriadaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      criadaParaDto(await this.folgas.criar(alvo, objeto(corpo))),
    );
  }

  @Papeis('administrador')
  @Get('ausencias')
  @RotaDeHorario('listarAusencias', 'Férias e ausências do profissional (administrador)')
  @Paginada()
  @ApiOkResponse({ type: AusenciasDto })
  async listarAusencias(
    @Param('id') id: string,
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AusenciasDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      paginaParaDto(await this.ausencias.listar(alvo, lerConsultaDeExcecoes(consulta))),
    );
  }

  @Papeis('administrador')
  @Post('ausencias')
  @HttpCode(201)
  @RotaDeHorario('criarAusencia', 'Cadastra férias ou ausência (administrador)')
  @ApiCreatedResponse({ type: AusenciaCriadaDto })
  async criarAusencia(
    @Param('id') id: string,
    @Body() corpo: CriarAusenciaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AusenciaCriadaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      criadaParaDto(await this.ausencias.criar(alvo, objeto(corpo))),
    );
  }

  @Papeis('administrador')
  @Get('bloqueios')
  @RotaDeHorario('listarBloqueios', 'Bloqueios do profissional (administrador)')
  @Paginada()
  @ApiOkResponse({ type: BloqueiosDto })
  async listarBloqueios(
    @Param('id') id: string,
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BloqueiosDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      paginaParaDto(await this.bloqueios.listar(alvo, lerConsultaDeExcecoes(consulta))),
    );
  }

  @Papeis('administrador')
  @Post('bloqueios')
  @HttpCode(201)
  @RotaDeHorario('criarBloqueio', 'Bloqueia um horário (administrador)')
  @ApiCreatedResponse({ type: BloqueioCriadoDto })
  async criarBloqueio(
    @Param('id') id: string,
    @Body() corpo: CriarBloqueioDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BloqueioCriadoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      criadaParaDto(await this.bloqueios.criar(alvo, objeto(corpo))),
    );
  }

  @Papeis('administrador')
  @Patch('folgas/:regraId')
  @RotaDeHorario('alterarFolga', 'Altera (administrador)')
  @ApiOkResponse({ type: FolgaDto, description: 'Estado atual (também sem mudança).' })
  @ApiResponse({ status: 409, description: 'Já há folga nesta data.' })
  async alterarFolga(
    @Param('id') id: string,
    @Param('regraId') regraId: string,
    @Body() corpo: AlterarFolgaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FolgaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      paraDto(await this.folgas.alterar(alvo, regraId, objeto(corpo))),
    );
  }

  @Papeis('administrador')
  @Delete('folgas/:regraId')
  @HttpCode(204)
  @RotaDeHorario('removerFolga', 'Remove (administrador)')
  @ApiNoContentResponse()
  async removerFolga(
    @Param('id') id: string,
    @Param('regraId') regraId: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    await traduzirErrosDeHorario(() => this.folgas.remover(alvo, regraId));
  }

  @Papeis('administrador')
  @Patch('ausencias/:regraId')
  @RotaDeHorario('alterarAusencia', 'Altera (administrador)')
  @ApiOkResponse({ type: AusenciaDto, description: 'Estado atual (também sem mudança).' })
  async alterarAusencia(
    @Param('id') id: string,
    @Param('regraId') regraId: string,
    @Body() corpo: AlterarAusenciaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AusenciaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      paraDto(await this.ausencias.alterar(alvo, regraId, objeto(corpo))),
    );
  }

  @Papeis('administrador')
  @Delete('ausencias/:regraId')
  @HttpCode(204)
  @RotaDeHorario('removerAusencia', 'Remove (administrador)')
  @ApiNoContentResponse()
  async removerAusencia(
    @Param('id') id: string,
    @Param('regraId') regraId: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    await traduzirErrosDeHorario(() => this.ausencias.remover(alvo, regraId));
  }

  @Papeis('administrador')
  @Patch('bloqueios/:regraId')
  @RotaDeHorario('alterarBloqueio', 'Altera (administrador)')
  @ApiOkResponse({ type: BloqueioDto, description: 'Estado atual (também sem mudança).' })
  async alterarBloqueio(
    @Param('id') id: string,
    @Param('regraId') regraId: string,
    @Body() corpo: AlterarBloqueioDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BloqueioDto> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    return traduzirErrosDeHorario(async () =>
      paraDto(await this.bloqueios.alterar(alvo, regraId, objeto(corpo))),
    );
  }

  @Papeis('administrador')
  @Delete('bloqueios/:regraId')
  @HttpCode(204)
  @RotaDeHorario('removerBloqueio', 'Remove (administrador)')
  @ApiNoContentResponse()
  async removerBloqueio(
    @Param('id') id: string,
    @Param('regraId') regraId: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    const alvo = { barbeariaId: vinculo.barbeariaId, profissionalId: id };
    await traduzirErrosDeHorario(() => this.bloqueios.remover(alvo, regraId));
  }
}
