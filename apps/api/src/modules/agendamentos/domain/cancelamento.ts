import type { Papel } from '../../../shared/autenticacao/papel.js';
import { lerTextoLivre, passaDoLimite, type StatusAgendamento } from './agendamento.js';
import {
  AgendamentoNaoPermitidoError,
  DadosAgendamentoInvalidosError,
  RegraVioladaError,
} from './erros.js';

export const MAXIMO_MOTIVO = 200;
/** Antecedência mínima do cancelamento pelo cliente (R8): constante do sistema. */
const PRAZO_DO_CLIENTE_MS = 2 * 60 * 60_000;

function regra(campo: string, mensagem: string): RegraVioladaError {
  return new RegraVioladaError(mensagem, [{ campo, mensagem }]);
}

/** Motivo opcional, só do administrador (R7). */
export function lerMotivo(valor: unknown, papel: Papel): string | null {
  const motivo = lerTextoLivre(valor);
  if (motivo === undefined) {
    throw new DadosAgendamentoInvalidosError([
      { campo: 'motivo', mensagem: 'O motivo deve ser um texto.' },
    ]);
  }
  if (motivo !== null && papel !== 'administrador') {
    throw regra('motivo', 'Só o administrador informa o motivo.');
  }
  if (passaDoLimite(motivo, MAXIMO_MOTIVO)) {
    throw regra('motivo', `O motivo tem no máximo ${MAXIMO_MOTIVO} caracteres.`);
  }
  return motivo;
}

/** Ordem das checagens: dono (403) → já cancelado (nada a fazer) → status → prazo (422). */
export function avaliarCancelamento({
  papel,
  ehDono,
  status,
  inicio,
  agora,
}: {
  papel: Papel;
  /** O agendamento é do cadastro de cliente da conta. */
  ehDono: boolean;
  status: StatusAgendamento;
  inicio: Date;
  agora: Date;
}): 'cancelar' | 'ja_cancelado' {
  if (papel !== 'administrador' && !(papel === 'cliente' && ehDono)) {
    throw new AgendamentoNaoPermitidoError();
  }
  if (status === 'cancelado') return 'ja_cancelado';
  if (status !== 'agendado' && status !== 'confirmado') {
    throw new RegraVioladaError('Este agendamento não pode mais ser cancelado.');
  }
  const antecedencia = inicio.getTime() - agora.getTime();
  if (papel === 'cliente' && antecedencia < PRAZO_DO_CLIENTE_MS) {
    throw new RegraVioladaError('O cancelamento precisa ser feito até 2 horas antes do horário.');
  }
  if (antecedencia <= 0) {
    throw new RegraVioladaError('O horário do agendamento já começou.');
  }
  return 'cancelar';
}
