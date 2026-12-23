import type { Provider } from '@nestjs/common';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { PublicadorEventos } from '../../shared/eventos.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import { AgendamentosAfetados } from './application/horarios/afetados.js';
import { ConsultarDisponibilidade } from './application/horarios/consultar-disponibilidade.js';
import { GerirAusencias, GerirBloqueios, GerirFolgas } from './application/horarios/excecoes.js';
import { AlterarDiaDaJornada, ConsultarJornada } from './application/horarios/jornada.js';
import {
  ExcecoesNoPeriodo,
  RepositorioAusencias,
  RepositorioBloqueios,
  RepositorioFolgas,
} from './application/horarios/portas-excecoes.js';
import { RepositorioJornada } from './application/horarios/portas.js';
import { RepositorioProfissional } from './application/portas.js';
import { ExcecoesNoPeriodoPostgres } from './infrastructure/horarios/excecoes-no-periodo-postgres.js';
import {
  RepositorioAusenciasPostgres,
  RepositorioBloqueiosPostgres,
  RepositorioFolgasPostgres,
} from './infrastructure/horarios/repositorios-excecoes-postgres.js';
import { RepositorioJornadaPostgres } from './infrastructure/horarios/repositorio-jornada-postgres.js';

/** Composição dos horários (spec 0008), dentro do módulo `profissionais`. */
export const PROVIDERS_DE_HORARIOS: Provider[] = [
  { provide: RepositorioJornada, useFactory: () => new RepositorioJornadaPostgres() },
  { provide: ExcecoesNoPeriodo, useFactory: () => new ExcecoesNoPeriodoPostgres() },
  {
    provide: ConsultarJornada,
    useFactory: (
      executor: ExecutorTransacional,
      profissionais: RepositorioProfissional,
      jornadas: RepositorioJornada,
    ): ConsultarJornada => new ConsultarJornada(executor, profissionais, jornadas),
    inject: [ExecutorTransacional, RepositorioProfissional, RepositorioJornada],
  },
  {
    provide: AlterarDiaDaJornada,
    useFactory: (
      executor: ExecutorTransacional,
      profissionais: RepositorioProfissional,
      jornadas: RepositorioJornada,
      relogio: Relogio,
      publicador: PublicadorEventos,
    ): AlterarDiaDaJornada =>
      new AlterarDiaDaJornada(executor, profissionais, jornadas, relogio, publicador),
    inject: [
      ExecutorTransacional,
      RepositorioProfissional,
      RepositorioJornada,
      Relogio,
      PublicadorEventos,
    ],
  },
  {
    provide: ConsultarDisponibilidade,
    useFactory: (
      executor: ExecutorTransacional,
      profissionais: RepositorioProfissional,
      jornadas: RepositorioJornada,
      excecoes: ExcecoesNoPeriodo,
      fuso: ConsultarFusoDaBarbearia,
      relogio: Relogio,
    ): ConsultarDisponibilidade =>
      new ConsultarDisponibilidade(executor, profissionais, jornadas, excecoes, fuso, relogio),
    inject: [
      ExecutorTransacional,
      RepositorioProfissional,
      RepositorioJornada,
      ExcecoesNoPeriodo,
      ConsultarFusoDaBarbearia,
      Relogio,
    ],
  },
  { provide: RepositorioFolgas, useFactory: () => new RepositorioFolgasPostgres() },
  {
    provide: GerirFolgas,
    useFactory: (
      executor: ExecutorTransacional,
      profissionais: RepositorioProfissional,
      repositorio: RepositorioFolgas,
      relogio: Relogio,
      fuso: ConsultarFusoDaBarbearia,
      publicador: PublicadorEventos,
      agendamentos: AgendamentosAfetados,
    ): GerirFolgas =>
      new GerirFolgas(
        executor,
        profissionais,
        repositorio,
        relogio,
        fuso,
        publicador,
        agendamentos,
      ),
    inject: [
      ExecutorTransacional,
      RepositorioProfissional,
      RepositorioFolgas,
      Relogio,
      ConsultarFusoDaBarbearia,
      PublicadorEventos,
      AgendamentosAfetados,
    ],
  },
  { provide: RepositorioAusencias, useFactory: () => new RepositorioAusenciasPostgres() },
  {
    provide: GerirAusencias,
    useFactory: (
      executor: ExecutorTransacional,
      profissionais: RepositorioProfissional,
      repositorio: RepositorioAusencias,
      relogio: Relogio,
      fuso: ConsultarFusoDaBarbearia,
      publicador: PublicadorEventos,
      agendamentos: AgendamentosAfetados,
    ): GerirAusencias =>
      new GerirAusencias(
        executor,
        profissionais,
        repositorio,
        relogio,
        fuso,
        publicador,
        agendamentos,
      ),
    inject: [
      ExecutorTransacional,
      RepositorioProfissional,
      RepositorioAusencias,
      Relogio,
      ConsultarFusoDaBarbearia,
      PublicadorEventos,
      AgendamentosAfetados,
    ],
  },
  { provide: RepositorioBloqueios, useFactory: () => new RepositorioBloqueiosPostgres() },
  {
    provide: GerirBloqueios,
    useFactory: (
      executor: ExecutorTransacional,
      profissionais: RepositorioProfissional,
      repositorio: RepositorioBloqueios,
      relogio: Relogio,
      fuso: ConsultarFusoDaBarbearia,
      publicador: PublicadorEventos,
      agendamentos: AgendamentosAfetados,
    ): GerirBloqueios =>
      new GerirBloqueios(
        executor,
        profissionais,
        repositorio,
        relogio,
        fuso,
        publicador,
        agendamentos,
      ),
    inject: [
      ExecutorTransacional,
      RepositorioProfissional,
      RepositorioBloqueios,
      Relogio,
      ConsultarFusoDaBarbearia,
      PublicadorEventos,
      AgendamentosAfetados,
    ],
  },
];
