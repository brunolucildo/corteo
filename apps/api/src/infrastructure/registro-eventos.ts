import type { EventoDeAgendamento } from '../shared/eventos.js';
import type { TransacaoBanco } from '../shared/executor-transacional.js';
import { eventoDominio } from './esquema/evento-dominio.js';

/**
 * Grava o evento na MESMA transação da mudança (`tx`): se uma falhar, as duas são desfeitas. Novos
 * eventos entram no tipo recebido; o identificador do agregado é o do agendamento.
 */
export async function registrarEvento(
  tx: TransacaoBanco,
  evento: EventoDeAgendamento,
  ocorridoEm: Date,
): Promise<void> {
  const { nome, tenantId, ...dados } = evento;
  await tx.insert(eventoDominio).values({
    tenantId,
    tipo: nome,
    agregadoId: dados.agendamentoId,
    dados: { ...dados },
    ocorridoEm,
  });
}
