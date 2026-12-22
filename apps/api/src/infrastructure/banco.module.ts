import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ExecutorTransacional } from '../shared/executor-transacional.js';
import { criarConexaoBanco, type ConexaoBanco } from './banco.js';
import {
  ExecutorTransacionalIndisponivel,
  ExecutorTransacionalPostgres,
} from './executor-transacional-postgres.js';
import { SondaBanco, SondaBancoPostgres } from './sonda-banco.js';

const CONEXAO_BANCO = Symbol('CONEXAO_BANCO');

@Global()
@Module({
  providers: [
    {
      provide: CONEXAO_BANCO,
      useFactory: (): ConexaoBanco | undefined => {
        const url = process.env['DATABASE_URL'];
        return url ? criarConexaoBanco(url) : undefined;
      },
    },
    {
      provide: SondaBanco,
      useFactory: (conexao: ConexaoBanco | undefined): SondaBanco =>
        new SondaBancoPostgres(conexao?.banco),
      inject: [CONEXAO_BANCO],
    },
    {
      provide: ExecutorTransacional,
      useFactory: (conexao: ConexaoBanco | undefined): ExecutorTransacional =>
        conexao
          ? new ExecutorTransacionalPostgres(conexao.pool)
          : new ExecutorTransacionalIndisponivel(),
      inject: [CONEXAO_BANCO],
    },
  ],
  exports: [SondaBanco, ExecutorTransacional],
})
export class BancoModule implements OnApplicationShutdown {
  constructor(@Inject(CONEXAO_BANCO) private readonly conexao: ConexaoBanco | undefined) {}

  /**
   * Fecha o pool só em `onApplicationShutdown`: no Nest a ordem é `onModuleDestroy` →
   * `beforeApplicationShutdown` (drenagem das tarefas em segundo plano) → fecha o HTTP →
   * `onApplicationShutdown`. Fechar antes cortaria o banco das tarefas ainda em andamento.
   */
  async onApplicationShutdown(): Promise<void> {
    await this.conexao?.pool.end();
  }
}
