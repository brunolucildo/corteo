import { describe, expect, it, vi } from 'vitest';
import type { VinculoDeClienteCriado } from '../shared/eventos.js';
import { LoggerJson } from '../shared/logger-json.js';
import { PublicadorEventosEmProcesso } from './publicador-eventos-em-processo.js';

// Identificadores FICTÍCIOS.
const EVENTO: VinculoDeClienteCriado = {
  nome: 'VinculoDeClienteCriado',
  vinculoId: 'vinculo-ficticio',
  contaId: 'conta-ficticia',
  tenantId: 'barbearia-ficticia',
  atorContaId: 'conta-ficticia',
};

describe('publicador de eventos em processo', () => {
  it('falha de um consumidor não lança, não impede o próximo e não registra a mensagem', async () => {
    const logger = new LoggerJson();
    const erro = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const publicador = new PublicadorEventosEmProcesso(logger);
    const recebidos: VinculoDeClienteCriado[] = [];
    publicador.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', () =>
      Promise.reject(new TypeError('mensagem sentinela')),
    );
    publicador.assinar<VinculoDeClienteCriado>('VinculoDeClienteCriado', async (e) => {
      recebidos.push(e);
    });

    await expect(publicador.publicar(EVENTO)).resolves.toBeUndefined();

    expect(recebidos).toEqual([EVENTO]);
    expect(erro.mock.calls).toEqual([
      ['falha_consumidor_evento', { evento: 'VinculoDeClienteCriado', tipoErro: 'TypeError' }],
    ]);
  });
});
