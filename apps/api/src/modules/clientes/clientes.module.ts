import { Module, type OnModuleInit } from '@nestjs/common';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { BarbeariaModule } from '../../nucleo/barbearia/barbearia.module.js';
import { PublicadorEventos, type VinculoDeClienteCriado } from '../../shared/eventos.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { Relogio } from '../../shared/relogio.js';
import { ConsultarNomeDaConta, IdentidadeAcessoModule } from '../identidade-acesso/index.js';
import { AlterarCliente } from './application/alterar-cliente.js';
import { ClientesDaBarbearia } from './application/clientes-da-barbearia.js';
import { ConsultarCliente } from './application/consultar-cliente.js';
import { CriarCliente } from './application/criar-cliente.js';
import { GarantirClienteDaConta } from './application/garantir-cliente-da-conta.js';
import { ListarClientes } from './application/listar-clientes.js';
import { RepositorioCliente } from './application/portas.js';
import { ClientesDaBarbeariaPostgres } from './infrastructure/clientes-da-barbearia-postgres.js';
import { RepositorioClientePostgres } from './infrastructure/repositorio-cliente-postgres.js';
import { ClientesController } from './presentation/clientes.controller.js';

/** Raiz de composição do módulo `clientes` (spec 0009). */
@Module({
  imports: [BarbeariaModule, IdentidadeAcessoModule],
  controllers: [ClientesController],
  providers: [
    { provide: RepositorioCliente, useFactory: () => new RepositorioClientePostgres() },
    { provide: ClientesDaBarbearia, useFactory: () => new ClientesDaBarbeariaPostgres() },
    {
      provide: CriarCliente,
      useFactory: (
        executor: ExecutorTransacional,
        clientes: RepositorioCliente,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): CriarCliente => new CriarCliente(executor, clientes, fusos, relogio),
      inject: [ExecutorTransacional, RepositorioCliente, ConsultarFusoDaBarbearia, Relogio],
    },
    {
      provide: AlterarCliente,
      useFactory: (
        executor: ExecutorTransacional,
        clientes: RepositorioCliente,
        fusos: ConsultarFusoDaBarbearia,
        relogio: Relogio,
      ): AlterarCliente => new AlterarCliente(executor, clientes, fusos, relogio),
      inject: [ExecutorTransacional, RepositorioCliente, ConsultarFusoDaBarbearia, Relogio],
    },
    {
      provide: ListarClientes,
      useFactory: (executor: ExecutorTransacional, clientes: RepositorioCliente): ListarClientes =>
        new ListarClientes(executor, clientes),
      inject: [ExecutorTransacional, RepositorioCliente],
    },
    {
      provide: ConsultarCliente,
      useFactory: (
        executor: ExecutorTransacional,
        clientes: RepositorioCliente,
      ): ConsultarCliente => new ConsultarCliente(executor, clientes),
      inject: [ExecutorTransacional, RepositorioCliente],
    },
    {
      provide: GarantirClienteDaConta,
      useFactory: (
        executor: ExecutorTransacional,
        clientes: RepositorioCliente,
        contas: ConsultarNomeDaConta,
        relogio: Relogio,
      ): GarantirClienteDaConta => new GarantirClienteDaConta(executor, clientes, contas, relogio),
      inject: [ExecutorTransacional, RepositorioCliente, ConsultarNomeDaConta, Relogio],
    },
  ],
  exports: [ClientesDaBarbearia],
})
export class ClientesModule implements OnModuleInit {
  constructor(
    private readonly eventos: PublicadorEventos,
    private readonly garantirCliente: GarantirClienteDaConta,
  ) {}

  /** Consumidor do evento de vínculo (spec 0009, R4). A falha não desfaz o vínculo. */
  onModuleInit(): void {
    this.eventos.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', (evento) =>
      this.garantirCliente.executar({
        barbeariaId: evento.tenantId,
        contaId: evento.contaId,
        atorContaId: evento.atorContaId,
      }),
    );
  }
}
