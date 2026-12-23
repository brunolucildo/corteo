import { Module } from '@nestjs/common';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { BarbeariaModule } from '../../nucleo/barbearia/barbearia.module.js';
import { PublicadorEventos } from '../../shared/eventos.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import { ClientesDaBarbearia, ClientesModule } from '../clientes/index.js';
import {
  AgendaDosProfissionais,
  ProfissionaisDaBarbearia,
  ProfissionaisModule,
} from '../profissionais/index.js';
import { ServicosDaBarbearia, ServicosModule } from '../servicos/index.js';
import { LeituraDaAgenda } from './application/agenda.js';
import { CancelarAgendamento } from './application/cancelar-agendamento.js';
import { ConsultarAgenda, ContarAgendamentosPorDia } from './application/consultar-agenda.js';
import { ConsultarProfissionaisDisponiveis } from './application/consultar-profissionais-disponiveis.js';
import { EditarAgendamento } from './application/editar-agendamento.js';
import { ConsultasDaAgenda, EdicaoDeAgendamentos } from './application/portas-administrativas.js';
import { RemarcarAgendamento } from './application/remarcar-agendamento.js';
import { ConsultasDaAgendaPostgres } from './infrastructure/consultas-da-agenda-postgres.js';
import { EdicaoDeAgendamentosPostgres } from './infrastructure/edicao-de-agendamentos-postgres.js';
import { ConsultarHorarios } from './application/consultar-horarios.js';
import { EscolherProfissional } from './application/escolher-profissional.js';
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
      provide: LeituraDaAgenda,
      useFactory: (
        profissionais: ProfissionaisDaBarbearia,
        agendamentos: RepositorioAgendamento,
      ): LeituraDaAgenda => new LeituraDaAgenda(profissionais, agendamentos),
      inject: [ProfissionaisDaBarbearia, RepositorioAgendamento],
    },
    {
      provide: EscolherProfissional,
      useFactory: (
        profissionais: ProfissionaisDaBarbearia,
        servicos: ServicosDaBarbearia,
        clientes: ClientesDaBarbearia,
        agendamentos: RepositorioAgendamento,
        agenda: LeituraDaAgenda,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): EscolherProfissional =>
        new EscolherProfissional(
          profissionais,
          servicos,
          clientes,
          agendamentos,
          agenda,
          fusos,
          relogio,
        ),
      inject: [
        ProfissionaisDaBarbearia,
        ServicosDaBarbearia,
        ClientesDaBarbearia,
        RepositorioAgendamento,
        LeituraDaAgenda,
        ConsultarFusoDaBarbearia,
        Relogio,
      ],
    },
    {
      provide: ConsultarHorarios,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        profissionais: ProfissionaisDaBarbearia,
        servicos: ServicosDaBarbearia,
        clientes: ClientesDaBarbearia,
        agenda: LeituraDaAgenda,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): ConsultarHorarios =>
        new ConsultarHorarios(
          executor,
          agendamentos,
          profissionais,
          servicos,
          clientes,
          agenda,
          fusos,
          relogio,
        ),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        ProfissionaisDaBarbearia,
        ServicosDaBarbearia,
        ClientesDaBarbearia,
        LeituraDaAgenda,
        ConsultarFusoDaBarbearia,
        Relogio,
      ],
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
        escolha: EscolherProfissional,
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
          escolha,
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
        EscolherProfissional,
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
    { provide: ConsultasDaAgenda, useFactory: () => new ConsultasDaAgendaPostgres() },
    { provide: EdicaoDeAgendamentos, useFactory: () => new EdicaoDeAgendamentosPostgres() },
    {
      provide: ConsultarAgenda,
      useFactory: (
        executor: ExecutorTransacional,
        consultas: ConsultasDaAgenda,
        profissionais: AgendaDosProfissionais,
        visao: VisaoDeAgendamentos,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): ConsultarAgenda =>
        new ConsultarAgenda(executor, consultas, profissionais, visao, fusos, relogio),
      inject: [
        ExecutorTransacional,
        ConsultasDaAgenda,
        AgendaDosProfissionais,
        VisaoDeAgendamentos,
        ConsultarFusoDaBarbearia,
        Relogio,
      ],
    },
    {
      provide: ContarAgendamentosPorDia,
      useFactory: (
        executor: ExecutorTransacional,
        consultas: ConsultasDaAgenda,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): ContarAgendamentosPorDia =>
        new ContarAgendamentosPorDia(executor, consultas, fusos, relogio),
      inject: [ExecutorTransacional, ConsultasDaAgenda, ConsultarFusoDaBarbearia, Relogio],
    },
    {
      provide: ConsultarProfissionaisDisponiveis,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        profissionais: ProfissionaisDaBarbearia,
        servicos: ServicosDaBarbearia,
        agenda: LeituraDaAgenda,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): ConsultarProfissionaisDisponiveis =>
        new ConsultarProfissionaisDisponiveis(
          executor,
          agendamentos,
          profissionais,
          servicos,
          agenda,
          fusos,
          relogio,
        ),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        ProfissionaisDaBarbearia,
        ServicosDaBarbearia,
        LeituraDaAgenda,
        ConsultarFusoDaBarbearia,
        Relogio,
      ],
    },
    {
      provide: RemarcarAgendamento,
      useFactory: (
        agendamentos: RepositorioAgendamento,
        edicoes: EdicaoDeAgendamentos,
        profissionais: ProfissionaisDaBarbearia,
        servicos: ServicosDaBarbearia,
        relogio: Relogio,
      ): RemarcarAgendamento =>
        new RemarcarAgendamento(agendamentos, edicoes, profissionais, servicos, relogio),
      inject: [
        RepositorioAgendamento,
        EdicaoDeAgendamentos,
        ProfissionaisDaBarbearia,
        ServicosDaBarbearia,
        Relogio,
      ],
    },
    {
      provide: EditarAgendamento,
      useFactory: (
        executor: ExecutorTransacional,
        agendamentos: RepositorioAgendamento,
        remarcacao: RemarcarAgendamento,
        visao: VisaoDeAgendamentos,
        publicador: PublicadorEventos,
      ): EditarAgendamento =>
        new EditarAgendamento(executor, agendamentos, remarcacao, visao, publicador),
      inject: [
        ExecutorTransacional,
        RepositorioAgendamento,
        RemarcarAgendamento,
        VisaoDeAgendamentos,
        PublicadorEventos,
      ],
    },
  ],
})
export class AgendamentosModule {}
