import {
  Body,
  Controller,
  Get,
  Headers,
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
import { TAMANHO_PAGINA_MAXIMO, TAMANHO_PAGINA_PADRAO } from '../../../shared/paginacao.js';
import { CancelarAgendamento } from '../application/cancelar-agendamento.js';
import {
  ConsultarAgenda,
  ContarAgendamentosPorDia,
  VISOES,
} from '../application/consultar-agenda.js';
import { ConsultarProfissionaisDisponiveis } from '../application/consultar-profissionais-disponiveis.js';
import { EditarAgendamento } from '../application/editar-agendamento.js';
import { ConsultarAgendamento, ListarAgendamentos } from '../application/consultar-agendamentos.js';
import { ConsultarHorarios } from '../application/consultar-horarios.js';
import { CriarAgendamento } from '../application/criar-agendamento.js';
import { STATUS_AGENDAMENTO } from '../application/portas.js';
import type { AgendamentoDetalhado, AgendamentoResumido } from '../application/visao.js';
import {
  AgendaDto,
  ContagemPorDiaDto,
  EditarAgendamentoDto,
  ProfissionalDisponivelDto,
} from './agenda.dto.js';
import {
  AgendamentoDetalhadoDto,
  AgendamentoDto,
  AgendamentosDto,
  CancelarAgendamentoDto,
  CriarAgendamentoDto,
  HorariosDisponiveisDto,
} from './agendamentos.dto.js';
import { lerConsultaDaAgenda, lerConsultaDaContagem } from './consulta-agenda.js';
import { lerConsultaDeAgendamentos } from './consulta-agendamentos.js';
import { lerConsultaDeHorarios } from './consulta-horarios.js';
import { traduzirErros } from './erros-http.js';

function resumoParaDto(agendamento: AgendamentoResumido): AgendamentoDto {
  return {
    ...agendamento,
    inicio: agendamento.inicio.toISOString(),
    fim: agendamento.fim.toISOString(),
    criadoEm: agendamento.criadoEm.toISOString(),
    atualizadoEm: agendamento.atualizadoEm.toISOString(),
  };
}

function paraDto({ historico, ...agendamento }: AgendamentoDetalhado): AgendamentoDetalhadoDto {
  const { observacoes, motivoCancelamento } = agendamento;
  return {
    ...resumoParaDto(agendamento),
    observacoes,
    ...(motivoCancelamento === undefined ? {} : { motivoCancelamento }),
    historico: historico.map((mudanca) => ({
      ...mudanca,
      ocorridoEm: mudanca.ocorridoEm.toISOString(),
    })),
  };
}

/** Cabeçalhos e erros comuns às rotas de agendamento. */
function Rota(operationId: string, summary: string): MethodDecorator {
  return (alvo, chave, descritor) => {
    for (const decorador of [
      ApiBearerAuth(),
      ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' }),
      ApiOperation({ operationId, summary }),
      ApiResponse({
        status: 400,
        description: 'Sem `X-Barbearia` válido ou requisição malformada.',
      }),
      ApiResponse({ status: 401, description: 'Sem token de acesso válido.' }),
      ApiResponse({ status: 403, description: 'Sem permissão para esta ação.' }),
    ]) {
      decorador(alvo, chave, descritor);
    }
  };
}

@ApiTags('agendamentos')
@Controller('agendamentos')
export class AgendamentosController {
  constructor(
    private readonly criarAgendamento: CriarAgendamento,
    private readonly cancelarAgendamento: CancelarAgendamento,
    private readonly consultarAgendamento: ConsultarAgendamento,
    private readonly listarAgendamentos: ListarAgendamentos,
    private readonly consultarHorarios: ConsultarHorarios,
    private readonly consultarAgenda: ConsultarAgenda,
    private readonly contarPorDia: ContarAgendamentosPorDia,
    private readonly profissionaisDisponiveis: ConsultarProfissionaisDisponiveis,
    private readonly editarAgendamento: EditarAgendamento,
  ) {}

  @Papeis('administrador', 'barbeiro', 'cliente')
  @Get()
  @Rota('listarAgendamentos', 'Agendamentos visíveis ao papel')
  @ApiQuery({ name: 'pagina', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'tamanho',
    required: false,
    type: Number,
    description: `Padrão ${TAMANHO_PAGINA_PADRAO}, máximo ${TAMANHO_PAGINA_MAXIMO}.`,
  })
  @ApiQuery({
    name: 'de',
    required: false,
    type: String,
    description: 'Primeiro dia (AAAA-MM-DD), inclusive, no fuso da barbearia.',
  })
  @ApiQuery({ name: 'ate', required: false, type: String, description: 'Último dia, inclusive.' })
  @ApiQuery({ name: 'profissionalId', required: false, type: String })
  @ApiQuery({ name: 'clienteId', required: false, type: String })
  @ApiQuery({ name: 'servicoId', required: false, type: String })
  @ApiQuery({
    name: 'status',
    required: false,
    type: String,
    description: `Um ou mais, por vírgula: ${STATUS_AGENDAMENTO.join(', ')}.`,
  })
  @ApiQuery({ name: 'ordenar', required: false, enum: ['inicio', '-inicio'] })
  @ApiOkResponse({ type: AgendamentosDto })
  async listar(
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AgendamentosDto> {
    res.setHeader('Cache-Control', 'no-store');
    const pedido = lerConsultaDeAgendamentos(consulta);
    const pagina = await this.listarAgendamentos.executar(
      vinculo.barbeariaId,
      autenticada.contaId,
      vinculo.papel,
      pedido,
    );
    return { ...pagina, itens: pagina.itens.map(resumoParaDto) };
  }

  // Antes de `:id`: senão o caminho seria lido como um id.
  @Papeis('administrador', 'barbeiro', 'cliente')
  @Get('horarios-disponiveis')
  @Rota('consultarHorariosDisponiveis', 'Inícios livres de um dia')
  @ApiQuery({
    name: 'data',
    required: false,
    type: String,
    description: 'AAAA-MM-DD; padrão: hoje no fuso da barbearia.',
  })
  @ApiQuery({
    name: 'servicoIds',
    required: true,
    type: String,
    description: 'De 1 a 20 ids, por vírgula.',
  })
  @ApiQuery({
    name: 'profissionalId',
    required: true,
    type: String,
    description: 'Id do profissional ou "qualquer".',
  })
  @ApiQuery({
    name: 'desconsiderarAgendamentoId',
    required: false,
    type: String,
    description: 'Só o administrador e o dono do agendamento.',
  })
  @ApiOkResponse({ type: HorariosDisponiveisDto })
  @ApiResponse({ status: 404, description: 'Agendamento a desconsiderar inexistente.' })
  @ApiResponse({ status: 422, description: 'Data, serviço, profissional ou cliente recusado.' })
  async horariosDisponiveis(
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HorariosDisponiveisDto> {
    res.setHeader('Cache-Control', 'no-store');
    const filtro = lerConsultaDeHorarios(consulta);
    return traduzirErros(async () => {
      const horarios = await this.consultarHorarios.executar({
        barbeariaId: vinculo.barbeariaId,
        contaId: autenticada.contaId,
        papel: vinculo.papel,
        filtro,
      });
      return {
        ...horarios,
        inicios: horarios.inicios.map((i) => ({ inicio: i.inicio.toISOString(), hora: i.hora })),
      };
    });
  }

  @Papeis('administrador')
  @Get('agenda')
  @Rota('consultarAgenda', 'Agenda do dia ou da semana (administrador)')
  @ApiQuery({ name: 'visao', required: false, enum: VISOES, description: 'Padrão `dia`.' })
  @ApiQuery({ name: 'data', required: false, type: String, description: 'Padrão: hoje no fuso.' })
  @ApiQuery({ name: 'profissionalId', required: false, type: String })
  @ApiOkResponse({ type: AgendaDto })
  async agenda(
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AgendaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const agenda = await this.consultarAgenda.executar(
      vinculo.barbeariaId,
      lerConsultaDaAgenda(consulta),
    );
    return { ...agenda, agendamentos: agenda.agendamentos.map(resumoParaDto) };
  }

  @Papeis('administrador')
  @Get('contagem-por-dia')
  @Rota('contarAgendamentosPorDia', 'Total por dia do mês (administrador)')
  @ApiQuery({ name: 'mes', required: false, type: String, description: 'AAAA-MM; padrão: atual.' })
  @ApiQuery({ name: 'profissionalId', required: false, type: String })
  @ApiQuery({ name: 'servicoId', required: false, type: String })
  @ApiQuery({
    name: 'status',
    required: false,
    type: String,
    description: 'Um ou mais, por vírgula. Sem ele, cancelados não contam.',
  })
  @ApiOkResponse({ type: ContagemPorDiaDto })
  async contagem(
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ContagemPorDiaDto> {
    res.setHeader('Cache-Control', 'no-store');
    return this.contarPorDia.executar(vinculo.barbeariaId, lerConsultaDaContagem(consulta));
  }

  @Papeis('administrador')
  @Get(':id/profissionais-disponiveis')
  @Rota('consultarProfissionaisDisponiveis', 'Quem pode ficar com o agendamento (administrador)')
  @ApiQuery({ name: 'inicio', required: false, type: String, description: 'Padrão: o atual.' })
  @ApiQuery({
    name: 'servicoIds',
    required: false,
    type: String,
    description: 'Por vírgula; padrão: os atuais.',
  })
  @ApiOkResponse({ type: [ProfissionalDisponivelDto] })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  @ApiResponse({ status: 422, description: 'Não editável, serviço ou horário recusado.' })
  async disponiveis(
    @Param('id') id: string,
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ProfissionalDisponivelDto[]> {
    res.setHeader('Cache-Control', 'no-store');
    const { inicio, servicoIds } = consulta;
    return traduzirErros(() =>
      this.profissionaisDisponiveis.executar(vinculo.barbeariaId, id, {
        inicio,
        servicoIds: typeof servicoIds === 'string' ? servicoIds.split(',') : servicoIds,
      }),
    );
  }

  @Papeis('administrador', 'barbeiro', 'cliente')
  @Get(':id')
  @Rota('consultarAgendamento', 'Detalhe com histórico')
  @ApiOkResponse({ type: AgendamentoDetalhadoDto })
  @ApiResponse({ status: 404, description: 'Inexistente ou fora do alcance do papel.' })
  async consultar(
    @Param('id') id: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AgendamentoDetalhadoDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErros(async () =>
      paraDto(
        await this.consultarAgendamento.executar(
          vinculo.barbeariaId,
          autenticada.contaId,
          vinculo.papel,
          id,
        ),
      ),
    );
  }

  @Papeis('administrador')
  @Patch(':id')
  @Rota('editarAgendamento', 'Edita serviços, profissional, horário e observações (administrador)')
  @ApiOkResponse({ type: AgendamentoDetalhadoDto, description: 'Também sem mudança nenhuma.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  @ApiResponse({ status: 409, description: 'Horário não disponível (conflito).' })
  @ApiResponse({ status: 422, description: 'Status, início ou regra violada.' })
  async editar(
    @Param('id') id: string,
    @Body() corpo: EditarAgendamentoDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AgendamentoDetalhadoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { profissionalId, servicoIds, inicio, observacoes } = objeto(corpo);
    return traduzirErros(async () =>
      paraDto(
        await this.editarAgendamento.executar({
          barbeariaId: vinculo.barbeariaId,
          contaId: autenticada.contaId,
          papel: vinculo.papel,
          id,
          entrada: { profissionalId, servicoIds, inicio, observacoes },
        }),
      ),
    );
  }

  @Papeis('administrador', 'cliente')
  @Post(':id/cancelar')
  @HttpCode(200)
  @Rota('cancelarAgendamento', 'Cancela (administrador, ou o cliente o seu até 2 h antes)')
  @ApiOkResponse({ type: AgendamentoDetalhadoDto, description: 'Também se já estava cancelado.' })
  @ApiResponse({ status: 404, description: 'Inexistente nesta barbearia.' })
  @ApiResponse({ status: 422, description: 'Status, prazo ou motivo não permitidos.' })
  async cancelar(
    @Param('id') id: string,
    @Body() corpo: CancelarAgendamentoDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AgendamentoDetalhadoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { motivo } = objeto(corpo);
    return traduzirErros(async () =>
      paraDto(
        await this.cancelarAgendamento.executar({
          barbeariaId: vinculo.barbeariaId,
          contaId: autenticada.contaId,
          papel: vinculo.papel,
          id,
          motivo,
        }),
      ),
    );
  }

  @Papeis('administrador', 'cliente')
  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: '8 a 64 caracteres; repetir a mesma chave devolve o mesmo agendamento.',
  })
  @ApiOperation({
    operationId: 'criarAgendamento',
    summary: 'Agenda (administrador, ou o cliente para si)',
  })
  @ApiCreatedResponse({ type: AgendamentoDetalhadoDto })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido ou requisição malformada.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Papel sem permissão, ou cliente de outra pessoa.' })
  @ApiResponse({ status: 409, description: 'Horário não disponível (conflito).' })
  @ApiResponse({ status: 422, description: 'Regra violada.' })
  async criar(
    @Body() corpo: CriarAgendamentoDto,
    @Headers('idempotency-key') chave: string | undefined,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AgendamentoDetalhadoDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { clienteId, profissionalId, servicoIds, inicio, observacoes } = objeto(corpo);
    return traduzirErros(async () =>
      paraDto(
        await this.criarAgendamento.executar({
          barbeariaId: vinculo.barbeariaId,
          contaId: autenticada.contaId,
          papel: vinculo.papel,
          entrada: { clienteId, profissionalId, servicoIds, inicio, observacoes, chave },
        }),
      ),
    );
  }
}
