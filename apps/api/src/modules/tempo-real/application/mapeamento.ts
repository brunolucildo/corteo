import type {
  AgendamentoAlterado,
  AgendamentoCancelado,
  AgendamentoCriado,
  AgendamentoStatusAlterado,
  DisponibilidadeDoProfissionalAlterada,
} from '../../../shared/eventos.js';
import { dataLocal } from '../../../shared/fuso.js';
import type { Envio, TipoDeAgendamento } from './contrato.js';

export type EventoDeOrigem =
  | AgendamentoCriado
  | AgendamentoAlterado
  | AgendamentoCancelado
  | AgendamentoStatusAlterado
  | DisponibilidadeDoProfissionalAlterada;

const TIPOS: Record<
  Exclude<EventoDeOrigem, DisponibilidadeDoProfissionalAlterada>['nome'],
  TipoDeAgendamento
> = {
  AgendamentoCriado: 'agendamento.criado',
  AgendamentoAlterado: 'agendamento.alterado',
  AgendamentoCancelado: 'agendamento.cancelado',
  AgendamentoStatusAlterado: 'agendamento.status_alterado',
};

/** `[inicio, fim)`: o fim exato à meia-noite não avança o dia. */
function datasDe(inicio: string, fim: string, fuso: string) {
  return {
    dataInicio: dataLocal(new Date(inicio), fuso),
    dataFim: dataLocal(new Date(Date.parse(fim) - 1), fuso),
  };
}

/** Os eventos de um evento de domínio. O conteúdo é montado campo a campo, nunca por cópia. */
export function mapear(
  origem: EventoDeOrigem,
  fuso: string,
  agora: Date,
  novoId: () => string,
): Envio[] {
  const barbeariaId = origem.tenantId.toLowerCase();
  const instante = agora.toISOString();

  const disponibilidade = (
    profissionalId: string,
    dataInicio: string | null,
    dataFim: string | null,
  ): Envio => ({
    destino: { tipo: 'barbearia', barbeariaId },
    evento: {
      id: novoId(),
      tipo: 'disponibilidade.alterada',
      instante,
      profissionalId,
      dataInicio,
      dataFim,
    },
  });

  if (origem.nome === 'DisponibilidadeDoProfissionalAlterada') {
    return [disponibilidade(origem.profissionalId, origem.dataInicio, origem.dataFim)];
  }

  const { agendamentoId, profissionalId, clienteId } = origem;
  const { dataInicio, dataFim } = datasDe(origem.inicio, origem.fim, fuso);
  const anterior = origem.nome === 'AgendamentoAlterado' ? origem.anterior : undefined;
  const profissionalIds = [
    ...new Set([profissionalId, anterior?.profissionalId ?? profissionalId]),
  ];
  const envios: Envio[] = [
    {
      destino: { tipo: 'agendamento', barbeariaId, profissionalIds, clienteId },
      evento: {
        id: novoId(),
        tipo: TIPOS[origem.nome],
        instante,
        agendamentoId,
        profissionalId,
        dataInicio,
        dataFim,
      },
    },
  ];
  if (origem.nome === 'AgendamentoStatusAlterado' && !origem.liberouHorario) return envios;
  // Editar só observações (ou serviços sem mudar o fim) não muda o que está livre.
  if (
    anterior &&
    anterior.profissionalId === profissionalId &&
    anterior.inicio === origem.inicio &&
    anterior.fim === origem.fim
  ) {
    return envios;
  }
  envios.push(disponibilidade(profissionalId, dataInicio, dataFim));
  if (anterior) {
    const antes = datasDe(anterior.inicio, anterior.fim, fuso);
    const mudou =
      anterior.profissionalId !== profissionalId ||
      antes.dataInicio !== dataInicio ||
      antes.dataFim !== dataFim;
    if (mudou) {
      envios.push(disponibilidade(anterior.profissionalId, antes.dataInicio, antes.dataFim));
    }
  }
  return envios;
}
