import { Module } from '@nestjs/common';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import { AlterarCategoria } from './application/alterar-categoria.js';
import { AlterarServico } from './application/alterar-servico.js';
import { ConsultarCategoria } from './application/consultar-categoria.js';
import { ConsultarServico } from './application/consultar-servico.js';
import { CriarCategoria } from './application/criar-categoria.js';
import { CriarServico } from './application/criar-servico.js';
import { ListarCategorias } from './application/listar-categorias.js';
import { ListarServicos } from './application/listar-servicos.js';
import { ServicosDaBarbearia } from './application/servicos-da-barbearia.js';
import {
  AlteracaoCategoria,
  AlteracaoServico,
  RepositorioCategoria,
  RepositorioServico,
} from './domain/repositorios.js';
import {
  AlteracaoCategoriaPostgres,
  RepositorioCategoriaPostgres,
} from './infrastructure/repositorio-categoria-postgres.js';
import {
  AlteracaoServicoPostgres,
  RepositorioServicoPostgres,
} from './infrastructure/repositorio-servico-postgres.js';
import { ServicosDaBarbeariaPostgres } from './infrastructure/servicos-da-barbearia-postgres.js';
import { CategoriasServicoController } from './presentation/categorias.controller.js';
import { ServicosController } from './presentation/servicos.controller.js';

/** Raiz de composição do módulo `servicos` (spec 0006). */
@Module({
  controllers: [CategoriasServicoController, ServicosController],
  providers: [
    { provide: ServicosDaBarbearia, useFactory: () => new ServicosDaBarbeariaPostgres() },
    {
      provide: RepositorioCategoria,
      useFactory: (executor: ExecutorTransacional): RepositorioCategoria =>
        new RepositorioCategoriaPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: RepositorioServico,
      useFactory: (executor: ExecutorTransacional): RepositorioServico =>
        new RepositorioServicoPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: AlteracaoCategoria,
      useFactory: (executor: ExecutorTransacional): AlteracaoCategoria =>
        new AlteracaoCategoriaPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: CriarCategoria,
      useFactory: (categorias: RepositorioCategoria, relogio: Relogio): CriarCategoria =>
        new CriarCategoria(categorias, relogio),
      inject: [RepositorioCategoria, Relogio],
    },
    {
      provide: AlterarCategoria,
      useFactory: (categorias: AlteracaoCategoria, relogio: Relogio): AlterarCategoria =>
        new AlterarCategoria(categorias, relogio),
      inject: [AlteracaoCategoria, Relogio],
    },
    {
      provide: ListarCategorias,
      useFactory: (categorias: RepositorioCategoria): ListarCategorias =>
        new ListarCategorias(categorias),
      inject: [RepositorioCategoria],
    },
    {
      provide: ConsultarCategoria,
      useFactory: (categorias: RepositorioCategoria): ConsultarCategoria =>
        new ConsultarCategoria(categorias),
      inject: [RepositorioCategoria],
    },
    {
      provide: AlteracaoServico,
      useFactory: (executor: ExecutorTransacional): AlteracaoServico =>
        new AlteracaoServicoPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: CriarServico,
      useFactory: (servicos: RepositorioServico, relogio: Relogio): CriarServico =>
        new CriarServico(servicos, relogio),
      inject: [RepositorioServico, Relogio],
    },
    {
      provide: AlterarServico,
      useFactory: (servicos: AlteracaoServico, relogio: Relogio): AlterarServico =>
        new AlterarServico(servicos, relogio),
      inject: [AlteracaoServico, Relogio],
    },
    {
      provide: ListarServicos,
      useFactory: (servicos: RepositorioServico): ListarServicos => new ListarServicos(servicos),
      inject: [RepositorioServico],
    },
    {
      provide: ConsultarServico,
      useFactory: (servicos: RepositorioServico): ConsultarServico =>
        new ConsultarServico(servicos),
      inject: [RepositorioServico],
    },
  ],
  exports: [ServicosDaBarbearia],
})
export class ServicosModule {}
