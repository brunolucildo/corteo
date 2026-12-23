import { Body, Controller, Get, Param, Patch, Query, Res } from '@nestjs/common';
import { ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  PAPEIS,
  Papeis,
  VinculoAutenticado,
  type VinculoResolvido,
} from '../../../../shared/autenticacao/index.js';
import { objeto } from '../../../../shared/corpo-requisicao.js';
import {
  ConsultarDisponibilidade,
  DIAS_MAXIMOS,
} from '../../application/horarios/consultar-disponibilidade.js';
import { AlterarDiaDaJornada, ConsultarJornada } from '../../application/horarios/jornada.js';
import { traduzirErrosDeHorario } from './erros-http.js';
import { AlterarDiaDto, DiaDaJornadaDto, DisponibilidadeDto, JornadaDto } from './horarios.dto.js';
import { RotaDeHorario } from './marcacoes-horarios.js';

@ApiTags('horarios')
@Controller('profissionais/:id')
export class HorariosController {
  constructor(
    private readonly consultarJornada: ConsultarJornada,
    private readonly alterarDiaDaJornada: AlterarDiaDaJornada,
    private readonly consultarDisponibilidade: ConsultarDisponibilidade,
  ) {}

  @Papeis('administrador')
  @Get('jornada')
  @RotaDeHorario('consultarJornada', 'Jornada semanal (administrador)')
  @ApiOkResponse({ type: JornadaDto })
  async jornada(
    @Param('id') id: string,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<JornadaDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErrosDeHorario(() => this.consultarJornada.executar(vinculo.barbeariaId, id));
  }

  @Papeis('administrador')
  @Patch('jornada/:diaSemana')
  @RotaDeHorario('alterarDiaDaJornada', 'Define os horários de um dia da semana (administrador)')
  @ApiOkResponse({ type: DiaDaJornadaDto })
  async alterarDia(
    @Param('id') id: string,
    @Param('diaSemana') diaSemana: string,
    @Body() corpo: AlterarDiaDto,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DiaDaJornadaDto> {
    res.setHeader('Cache-Control', 'no-store');
    const { faixas, intervalos } = objeto(corpo);
    return traduzirErrosDeHorario(() =>
      this.alterarDiaDaJornada.executar({
        barbeariaId: vinculo.barbeariaId,
        profissionalId: id,
        diaSemana,
        entrada: { faixas, intervalos },
      }),
    );
  }

  @Papeis(...PAPEIS)
  @Get('disponibilidade-configurada')
  @RotaDeHorario('consultarDisponibilidadeConfigurada', 'Janelas livres configuradas')
  @ApiQuery({ name: 'data', required: false, type: String, format: 'date' })
  @ApiQuery({
    name: 'dias',
    required: false,
    type: Number,
    description: `De 1 a ${DIAS_MAXIMOS}; padrão 1.`,
  })
  @ApiOkResponse({ type: DisponibilidadeDto })
  async disponibilidade(
    @Param('id') id: string,
    @Query() consulta: Record<string, unknown>,
    @VinculoAutenticado() vinculo: VinculoResolvido,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DisponibilidadeDto> {
    res.setHeader('Cache-Control', 'no-store');
    return traduzirErrosDeHorario(async () => {
      const resposta = await this.consultarDisponibilidade.executar({
        barbeariaId: vinculo.barbeariaId,
        papel: vinculo.papel,
        profissionalId: id,
        data: consulta['data'],
        dias: consulta['dias'],
      });
      return {
        fuso: resposta.fuso,
        dias: resposta.dias.map(({ data, janelas }) => ({
          data,
          janelas: janelas.map(({ inicio, fim, inicioEm, fimEm }) => ({
            inicio,
            fim,
            inicioEm: inicioEm.toISOString(),
            fimEm: fimEm.toISOString(),
          })),
        })),
      };
    });
  }
}
