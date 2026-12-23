import { Controller, Headers, Sse, type MessageEvent } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Observable } from 'rxjs';
import {
  CABECALHO_BARBEARIA,
  ContaAutenticada,
  Papeis,
  VinculoAutenticado,
  type DadosContaAutenticada,
  type VinculoResolvido,
} from '../../../shared/autenticacao/index.js';
import { AcessoTempoReal } from '../application/acesso.js';
import { ConexoesTempoReal, type DadosDaConexao } from '../application/conexoes.js';
import {
  ConexaoAbertaDto,
  ConexaoEncerradaDto,
  EventoDeAgendamentoDto,
  EventoDeDisponibilidadeDto,
} from './eventos.dto.js';

/** Quanto pode esperar um cliente que não lê, antes de a conexão ser derrubada. */
const MAXIMO_PENDENTE = 64 * 1024;
const PREFIXO_DO_TOKEN = 'Bearer ';

const EVENTOS = [
  EventoDeAgendamentoDto,
  EventoDeDisponibilidadeDto,
  ConexaoAbertaDto,
  ConexaoEncerradaDto,
];

@ApiTags('eventos')
@Controller('eventos')
export class EventosController {
  constructor(
    private readonly acesso: AcessoTempoReal,
    private readonly conexoes: ConexoesTempoReal,
  ) {}

  /** O token vai só no cabeçalho `Authorization`: nunca na URL. */
  @Sse('', { maxPendingDataLength: MAXIMO_PENDENTE })
  @Papeis('administrador', 'barbeiro', 'cliente')
  @ApiBearerAuth()
  @ApiHeader({ name: CABECALHO_BARBEARIA, required: true, description: 'Id da barbearia.' })
  @ApiOperation({ operationId: 'acompanharEventos', summary: 'Fluxo SSE da barbearia.' })
  @ApiExtraModels(...EVENTOS)
  @ApiResponse({
    status: 200,
    description: 'Fluxo de eventos; cada `data:` é um destes objetos. `:` é o batimento.',
    content: {
      'text/event-stream': {
        schema: { oneOf: EVENTOS.map((dto) => ({ $ref: getSchemaPath(dto) })) },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Sem `X-Barbearia` válido.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 403, description: 'Sem vínculo ativo na barbearia.' })
  @ApiResponse({ status: 503, description: 'Banco indisponível.' })
  async abrir(
    @ContaAutenticada() { contaId, expiraEm }: DadosContaAutenticada,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Headers('authorization') autorizacao: string,
  ): Promise<Observable<MessageEvent>> {
    const barbeariaId = vinculo.barbeariaId.toLowerCase();
    // Antes de abrir o fluxo, para uma falha aqui ainda sair como `problem+json`.
    const acesso = await this.acesso.ler(barbeariaId, contaId, vinculo.papel);
    const dados: DadosDaConexao = {
      ...acesso,
      barbeariaId,
      contaId,
      papel: vinculo.papel,
      expiraEm,
      token: autorizacao.slice(PREFIXO_DO_TOKEN.length),
    };
    return new Observable((assinante) =>
      this.conexoes.registrar(dados, {
        enviar: (evento) => assinante.next({ id: evento.id, data: evento }),
        pulsar: () => assinante.next({ comment: 'batimento' }),
        concluir: () => assinante.complete(),
      }),
    );
  }
}
