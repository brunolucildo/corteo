// Leitura de um fluxo SSE real nos testes (app e integração): `supertest` não entrega em partes.
import type { INestApplication } from '@nestjs/common';
import type { AddressInfo } from 'node:net';

export interface EventoRecebido {
  id: string;
  tipo: string;
  [campo: string]: unknown;
}

export interface FluxoAberto {
  resposta: Response;
  eventos: EventoRecebido[];
  /** Todo o texto recebido, inclusive os comentários. */
  texto(): string;
  /** Espera até haver `quantidade` eventos. */
  ate(quantidade: number): Promise<EventoRecebido[]>;
  /** Resolve quando o servidor encerra o fluxo. */
  fim: Promise<void>;
  fechar(): void;
}

export async function escutar(app: INestApplication): Promise<string> {
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

export async function abrirFluxo(
  base: string,
  cabecalhos: Record<string, string>,
): Promise<FluxoAberto> {
  const controle = new AbortController();
  const resposta = await fetch(`${base}/v1/eventos`, {
    headers: cabecalhos,
    signal: controle.signal,
  });
  const eventos: EventoRecebido[] = [];
  let texto = '';
  let lido = 0;
  const fim = (async () => {
    const decodificador = new TextDecoder();
    try {
      for await (const pedaco of resposta.body as unknown as AsyncIterable<Uint8Array>) {
        texto += decodificador.decode(pedaco, { stream: true });
        for (;;) {
          const corte = texto.indexOf('\n\n', lido);
          if (corte < 0) break;
          const dados = /^data: (.*)$/m.exec(texto.slice(lido, corte))?.[1];
          if (dados) eventos.push(JSON.parse(dados) as EventoRecebido);
          lido = corte + 2;
        }
      }
    } catch {
      // Aberto pelo teste e abortado por ele.
    }
  })();
  return {
    resposta,
    eventos,
    texto: () => texto,
    ate: async (quantidade) => {
      const limite = Date.now() + 5000;
      while (eventos.length < quantidade) {
        if (Date.now() > limite) {
          throw new Error(`esperava ${quantidade} eventos, chegaram ${eventos.length}`);
        }
        await new Promise((resolver) => setTimeout(resolver, 10));
      }
      return eventos;
    },
    fim,
    fechar: () => controle.abort(),
  };
}
