import { Global, Module, type BeforeApplicationShutdown } from '@nestjs/common';
import { LoggerJson } from '../shared/logger-json.js';
import { TrabalhoSegundoPlano } from '../shared/trabalho-segundo-plano.js';

const LIMITE_DRENAGEM_MS = 10_000;

/** Fila em memória do processo: `setImmediate` garante que a tarefa começa depois da resposta. */
export class TrabalhoSegundoPlanoEmProcesso
  extends TrabalhoSegundoPlano
  implements BeforeApplicationShutdown
{
  private readonly pendentes = new Set<Promise<void>>();

  constructor(
    private readonly logger: LoggerJson = new LoggerJson(),
    private readonly limiteDrenagemMs: number = LIMITE_DRENAGEM_MS,
  ) {
    super();
  }

  disparar(nome: string, correlationId: string, tarefa: () => Promise<void>): void {
    const pendente = new Promise<void>((resolver) => {
      setImmediate(() => {
        void this.executar(nome, correlationId, tarefa).finally(resolver);
      });
    });
    this.pendentes.add(pendente);
    void pendente.finally(() => this.pendentes.delete(pendente));
  }

  private async executar(
    nome: string,
    correlationId: string,
    tarefa: () => Promise<void>,
  ): Promise<void> {
    try {
      await tarefa();
    } catch (erro) {
      // Só o nome do tipo do erro: a mensagem pode conter e-mail, token ou corpo do provedor.
      this.logger.error('falha_segundo_plano', {
        tarefa: nome,
        tipoErro: erro instanceof Error ? erro.name : 'desconhecido',
        correlationId,
      });
    }
  }

  async aguardarTodos(): Promise<void> {
    while (this.pendentes.size > 0) {
      await Promise.allSettled([...this.pendentes]);
    }
  }

  /** Desligamento ordenado: termina o que está em andamento (com teto), antes de fechar o servidor. */
  async beforeApplicationShutdown(): Promise<void> {
    let temporizador: NodeJS.Timeout | undefined;
    const teto = new Promise<void>((resolver) => {
      temporizador = setTimeout(resolver, this.limiteDrenagemMs);
      temporizador.unref();
    });
    try {
      await Promise.race([this.aguardarTodos(), teto]);
    } finally {
      clearTimeout(temporizador);
    }
  }
}

@Global()
@Module({
  providers: [
    { provide: TrabalhoSegundoPlano, useFactory: () => new TrabalhoSegundoPlanoEmProcesso() },
  ],
  exports: [TrabalhoSegundoPlano],
})
export class TrabalhoSegundoPlanoModule {}
