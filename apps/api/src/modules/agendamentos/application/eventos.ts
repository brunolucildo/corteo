import type { DadosDeEventoDeAgendamento } from '../../../shared/eventos.js';
import type { OrigemAgendamento } from '../domain/agendamento.js';
import type { LinhaDeAgendamento } from './portas.js';

/** Campo a campo: observações, motivo e nomes nunca entram. */
export function eventoDeAgendamento(
  barbeariaId: string,
  { id, clienteId, profissionalId, inicio, fim }: LinhaDeAgendamento,
  atorContaId: string,
  atorPapel: OrigemAgendamento,
): DadosDeEventoDeAgendamento {
  return {
    tenantId: barbeariaId,
    agendamentoId: id,
    clienteId,
    profissionalId,
    inicio: inicio.toISOString(),
    fim: fim.toISOString(),
    atorContaId,
    atorPapel,
  };
}
