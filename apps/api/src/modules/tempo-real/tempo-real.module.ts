import {
  Module,
  type BeforeApplicationShutdown,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { BarbeariaModule } from '../../nucleo/barbearia/barbearia.module.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import { PublicadorEventos } from '../../shared/eventos.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import { ClientesDaBarbearia, ClientesModule } from '../clientes/index.js';
import { IdentidadeAcessoModule } from '../identidade-acesso/index.js';
import { ProfissionaisDaBarbearia, ProfissionaisModule } from '../profissionais/index.js';
import { AcessoTempoReal } from './application/acesso.js';
import { ConexoesTempoReal, PERIODO_DO_PULSO_MS } from './application/conexoes.js';
import { mapear, type EventoDeOrigem } from './application/mapeamento.js';
import { EventosController } from './presentation/eventos.controller.js';

const EVENTOS_DE_ORIGEM: EventoDeOrigem['nome'][] = [
  'AgendamentoCriado',
  'AgendamentoAlterado',
  'AgendamentoCancelado',
  'AgendamentoStatusAlterado',
  'DisponibilidadeDoProfissionalAlterada',
];

/** Raiz de composição do módulo transversal `tempo-real` (spec 0013, ADR 0035). */
@Module({
  imports: [BarbeariaModule, IdentidadeAcessoModule, ProfissionaisModule, ClientesModule],
  controllers: [EventosController],
  providers: [
    {
      provide: AcessoTempoReal,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: ProfissionaisDaBarbearia,
        clientes: ClientesDaBarbearia,
        fusos: ConsultarFusoDaBarbearia,
        verificador: VerificadorAcesso,
        resolvedor: ResolvedorVinculo,
      ): AcessoTempoReal =>
        new AcessoTempoReal(executor, profissionais, clientes, fusos, verificador, resolvedor),
      inject: [
        ExecutorTransacional,
        ProfissionaisDaBarbearia,
        ClientesDaBarbearia,
        ConsultarFusoDaBarbearia,
        VerificadorAcesso,
        ResolvedorVinculo,
      ],
    },
    {
      provide: ConexoesTempoReal,
      useFactory: (relogio: Relogio, acesso: AcessoTempoReal): ConexoesTempoReal =>
        new ConexoesTempoReal(relogio, (dados) => acesso.revalidar(dados)),
      inject: [Relogio, AcessoTempoReal],
    },
  ],
})
export class TempoRealModule implements OnModuleInit, OnModuleDestroy, BeforeApplicationShutdown {
  private temporizador: NodeJS.Timeout | undefined;

  constructor(
    private readonly eventos: PublicadorEventos,
    private readonly conexoes: ConexoesTempoReal,
    private readonly relogio: Relogio,
  ) {}

  onModuleInit(): void {
    for (const nome of EVENTOS_DE_ORIGEM) {
      this.eventos.assinar<EventoDeOrigem>(nome, async (evento) => {
        this.conexoes.publicar(evento.tenantId.toLowerCase(), (fuso) =>
          mapear(evento, fuso, this.relogio.agora(), randomUUID),
        );
      });
    }
    // Um só temporizador para todas as conexões; não segura o processo aberto.
    this.temporizador = setInterval(() => void this.conexoes.pulsar(), PERIODO_DO_PULSO_MS);
    this.temporizador.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.temporizador);
  }

  beforeApplicationShutdown(): void {
    this.conexoes.encerrarTodas();
  }
}
