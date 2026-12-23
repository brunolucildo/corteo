import { Module } from '@nestjs/common';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { BarbeariaModule } from '../../nucleo/barbearia/barbearia.module.js';
import { PublicadorEventos } from '../../shared/eventos.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import { ClientesDaBarbearia, ClientesModule } from '../clientes/index.js';
import { ProfissionaisDaBarbearia, ProfissionaisModule } from '../profissionais/index.js';
import { ServicosDaBarbearia, ServicosModule } from '../servicos/index.js';
import { CancelarAgendamento } from './application/cancelar-agendamento.js';
import { ConsultarAgendamento, ListarAgendamentos } from './application/consultar-agendamentos.js';
import { CriarAgendamento } from './application/criar-agendamento.js';
import { RepositorioAgendamento } from './application/portas.js';
import { VisaoDeAgendamentos } from './application/visao.js';
import { RepositorioAgendamentoPostgres } from './infrastructure/repositorio-agendamento-postgres.js';
import { AgendamentosController } from './presentation/agendamentos.controller.js';

/** Raiz de composição do módulo `agendamentos` (spec 0011). */
@Module({
  imports: [BarbeariaModule, ClientesModule, ProfissionaisModule, ServicosModule],
  controllers: [AgendamentosController],
  providers: [
    { provide: RepositorioAgendamento, useFactory: () => new RepositorioAgendamentoPostgres() },
    {
      provide: VisaoDeAgendamentos,
      useFactory: (
        profissionais: ProfissionaisDaBarbearia,
        clientes: ClientesDaBarbearia,
      ): VisaoDeAgendamentos => new VisaoDeAgendamentos(profissionais, clientes),
      inject: [ProfissionaisDaBarbearia, ClientesDaBarbearia],
    },
    {
      provide: CriarAgendamento,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        profissionais: ProfissionaisDaBarbearia,
        servicos: ServicosDaBarbearia,
        clientes: ClientesDaBarbearia,
        visao: VisaoDeAgendamentos,
        publicador: PublicadorEventos,
        relogio: Relogio,
      ): CriarAgendamento =>
        new CriarAgendamento(
          executor,
          agendamentos,
          profissionais,
          servicos,
          clientes,
          visao,
          publicador,
          relogio,
        ),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        ProfissionaisDaBarbearia,
        ServicosDaBarbearia,
        ClientesDaBarbearia,
        VisaoDeAgendamentos,
        PublicadorEventos,
        Relogio,
      ],
    },
    {
      provide: CancelarAgendamento,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        clientes: ClientesDaBarbearia,
        visao: VisaoDeAgendamentos,
        publicador: PublicadorEventos,
        relogio: Relogio,
      ): CancelarAgendamento =>
        new CancelarAgendamento(executor, agendamentos, clientes, visao, publicador, relogio),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        ClientesDaBarbearia,
        VisaoDeAgendamentos,
        PublicadorEventos,
        Relogio,
      ],
    },
    {
      provide: ConsultarAgendamento,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        profissionais: ProfissionaisDaBarbearia,
        clientes: ClientesDaBarbearia,
        visao: VisaoDeAgendamentos,
      ): ConsultarAgendamento =>
        new ConsultarAgendamento(executor, agendamentos, profissionais, clientes, visao),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        ProfissionaisDaBarbearia,
        ClientesDaBarbearia,
        VisaoDeAgendamentos,
      ],
    },
    {
      provide: ListarAgendamentos,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        profissionais: ProfissionaisDaBarbearia,
        clientes: ClientesDaBarbearia,
        visao: VisaoDeAgendamentos,
        fusos: ConsultarFusoDaBarbearia,
      ): ListarAgendamentos =>
        new ListarAgendamentos(executor, agendamentos, profissionais, clientes, visao, fusos),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        ProfissionaisDaBarbearia,
        ClientesDaBarbearia,
        VisaoDeAgendamentos,
        ConsultarFusoDaBarbearia,
      ],
    },
  ],
})
export class AgendamentosModule {}
