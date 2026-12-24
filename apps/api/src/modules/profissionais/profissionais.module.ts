import { Module } from '@nestjs/common';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { BarbeariaModule } from '../../nucleo/barbearia/barbearia.module.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import {
  DesativarVinculoBarbeiro,
  GarantirVinculoBarbeiro,
  IdentidadeAcessoModule,
  LocalizarContaPorEmail,
} from '../identidade-acesso/index.js';
import { ServicosDaBarbearia, ServicosModule } from '../servicos/index.js';
import { AgendaDosProfissionais } from './application/agenda-dos-profissionais.js';
import { AssociarConta } from './application/associar-conta.js';
import { AlterarProfissional } from './application/alterar-profissional.js';
import { ConsultarProfissional } from './application/consultar-profissional.js';
import { CriarProfissional } from './application/criar-profissional.js';
import { ListarProfissionais } from './application/listar-profissionais.js';
import { ExcecoesNoPeriodo } from './application/horarios/portas-excecoes.js';
import { RepositorioJornada } from './application/horarios/portas.js';
import { ContaDoProfissional, RepositorioProfissional } from './application/portas.js';
import { ProfissionaisDaBarbearia } from './application/profissionais-da-barbearia.js';
import { RemoverConta } from './application/remover-conta.js';
import { VisaoDeProfissionais } from './application/visao.js';
import { AgendaDosProfissionaisPostgres } from './infrastructure/agenda-dos-profissionais-postgres.js';
import { ContaDoProfissionalPostgres } from './infrastructure/conta-do-profissional-postgres.js';
import { ProfissionaisDaBarbeariaPostgres } from './infrastructure/profissionais-da-barbearia-postgres.js';
import { RepositorioProfissionalPostgres } from './infrastructure/repositorio-profissional-postgres.js';
import { PROVIDERS_DE_HORARIOS } from './horarios.providers.js';
import { ExcecoesController } from './presentation/horarios/excecoes.controller.js';
import { HorariosController } from './presentation/horarios/horarios.controller.js';
import { ProfissionaisController } from './presentation/profissionais.controller.js';

/** Raiz de composição do módulo `profissionais` (spec 0007). */
@Module({
  imports: [BarbeariaModule, IdentidadeAcessoModule, ServicosModule],
  controllers: [ProfissionaisController, HorariosController, ExcecoesController],
  providers: [
    ...PROVIDERS_DE_HORARIOS,
    { provide: RepositorioProfissional, useFactory: () => new RepositorioProfissionalPostgres() },
    {
      provide: VisaoDeProfissionais,
      useFactory: (
        profissionais: RepositorioProfissional,
        servicos: ServicosDaBarbearia,
      ): VisaoDeProfissionais => new VisaoDeProfissionais(profissionais, servicos),
      inject: [RepositorioProfissional, ServicosDaBarbearia],
    },
    {
      provide: CriarProfissional,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: RepositorioProfissional,
        servicos: ServicosDaBarbearia,
        visao: VisaoDeProfissionais,
        relogio: Relogio,
      ): CriarProfissional =>
        new CriarProfissional(executor, profissionais, servicos, visao, relogio),
      inject: [
        ExecutorTransacional,
        RepositorioProfissional,
        ServicosDaBarbearia,
        VisaoDeProfissionais,
        Relogio,
      ],
    },
    {
      provide: AlterarProfissional,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: RepositorioProfissional,
        servicos: ServicosDaBarbearia,
        visao: VisaoDeProfissionais,
        relogio: Relogio,
      ): AlterarProfissional =>
        new AlterarProfissional(executor, profissionais, servicos, visao, relogio),
      inject: [
        ExecutorTransacional,
        RepositorioProfissional,
        ServicosDaBarbearia,
        VisaoDeProfissionais,
        Relogio,
      ],
    },
    {
      provide: ListarProfissionais,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: RepositorioProfissional,
        visao: VisaoDeProfissionais,
      ): ListarProfissionais => new ListarProfissionais(executor, profissionais, visao),
      inject: [ExecutorTransacional, RepositorioProfissional, VisaoDeProfissionais],
    },
    {
      provide: ConsultarProfissional,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: RepositorioProfissional,
        visao: VisaoDeProfissionais,
      ): ConsultarProfissional => new ConsultarProfissional(executor, profissionais, visao),
      inject: [ExecutorTransacional, RepositorioProfissional, VisaoDeProfissionais],
    },
    {
      provide: ProfissionaisDaBarbearia,
      useFactory: (
        profissionais: RepositorioProfissional,
        jornadas: RepositorioJornada,
        excecoes: ExcecoesNoPeriodo,
        fuso: ConsultarFusoDaBarbearia,
      ): ProfissionaisDaBarbearia =>
        new ProfissionaisDaBarbeariaPostgres(profissionais, jornadas, excecoes, fuso),
      inject: [
        RepositorioProfissional,
        RepositorioJornada,
        ExcecoesNoPeriodo,
        ConsultarFusoDaBarbearia,
      ],
    },
    {
      provide: AgendaDosProfissionais,
      useFactory: (
        jornadas: RepositorioJornada,
        excecoes: ExcecoesNoPeriodo,
      ): AgendaDosProfissionais => new AgendaDosProfissionaisPostgres(jornadas, excecoes),
      inject: [RepositorioJornada, ExcecoesNoPeriodo],
    },
    { provide: ContaDoProfissional, useFactory: () => new ContaDoProfissionalPostgres() },
    {
      provide: AssociarConta,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: RepositorioProfissional,
        contas: ContaDoProfissional,
        localizarConta: LocalizarContaPorEmail,
        garantirVinculo: GarantirVinculoBarbeiro,
        visao: VisaoDeProfissionais,
        relogio: Relogio,
      ): AssociarConta =>
        new AssociarConta(
          executor,
          profissionais,
          contas,
          localizarConta,
          garantirVinculo,
          visao,
          relogio,
        ),
      inject: [
        ExecutorTransacional,
        RepositorioProfissional,
        ContaDoProfissional,
        LocalizarContaPorEmail,
        GarantirVinculoBarbeiro,
        VisaoDeProfissionais,
        Relogio,
      ],
    },
    {
      provide: RemoverConta,
      useFactory: (
        executor: ExecutorTransacional,
        profissionais: RepositorioProfissional,
        contas: ContaDoProfissional,
        desativarVinculo: DesativarVinculoBarbeiro,
        relogio: Relogio,
      ): RemoverConta =>
        new RemoverConta(executor, profissionais, contas, desativarVinculo, relogio),
      inject: [
        ExecutorTransacional,
        RepositorioProfissional,
        ContaDoProfissional,
        DesativarVinculoBarbeiro,
        Relogio,
      ],
    },
  ],
  exports: [ProfissionaisDaBarbearia, AgendaDosProfissionais],
})
export class ProfissionaisModule {}
