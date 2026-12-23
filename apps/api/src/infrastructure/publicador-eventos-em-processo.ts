import { Global, Module } from '@nestjs/common';
import { PublicadorEventos, type EventoDominio } from '../shared/eventos.js';
import { LoggerJson } from '../shared/logger-json.js';

type Consumidor = (evento: EventoDominio) => Promise<void>;

/** Entrega síncrona no próprio processo, um consumidor por vez. */
export class PublicadorEventosEmProcesso extends PublicadorEventos {
  private readonly consumidores = new Map<string, Consumidor[]>();

  constructor(private readonly logger: LoggerJson = new LoggerJson()) {
    super();
  }

  assinar<E extends EventoDominio>(
    nome: E['nome'],
    consumidor: (evento: E) => Promise<void>,
  ): void {
    this.consumidores.set(nome, [
      ...(this.consumidores.get(nome) ?? []),
      // A chave do mapa é o nome do evento, que determina o tipo.
      consumidor as Consumidor,
    ]);
  }

  async publicar<E extends EventoDominio>(evento: E): Promise<void> {
    for (const consumidor of this.consumidores.get(evento.nome) ?? []) {
      try {
        await consumidor(evento);
      } catch (erro) {
        // Só o nome do evento e o tipo do erro: a mensagem pode conter dado pessoal.
        this.logger.error('falha_consumidor_evento', {
          evento: evento.nome,
          tipoErro: erro instanceof Error ? erro.name : 'desconhecido',
        });
      }
    }
  }
}

@Global()
@Module({
  providers: [{ provide: PublicadorEventos, useFactory: () => new PublicadorEventosEmProcesso() }],
  exports: [PublicadorEventos],
})
export class EventosModule {}
