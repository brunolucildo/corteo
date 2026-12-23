import {
  MAXIMO_OBSERVACOES,
  MAXIMO_SERVICOS,
  lerId,
  lerInstante,
  lerServicos,
  lerTextoLivre,
  passaDoLimite,
  type StatusAgendamento,
} from './agendamento.js';
import { DadosAgendamentoInvalidosError, RegraVioladaError, type ErroDeCampo } from './erros.js';

/** O que chega do `PATCH`, sem conversão; `undefined` = não enviado. */
export interface EntradaDeEdicao {
  profissionalId: unknown;
  servicoIds: unknown;
  inicio: unknown;
  observacoes: unknown;
}

export interface Edicao {
  profissionalId?: string;
  servicoIds?: string[];
  inicio?: Date;
  observacoes?: string | null;
}

/** Nomes que a auditoria guarda: nunca valores. */
export type CampoEditado = 'profissionalId' | 'servicos' | 'inicio' | 'observacoes';

/** Primeiro o formato (400, todos de uma vez), depois o limite das observações (422). */
export function lerEdicao(entrada: EntradaDeEdicao): Edicao {
  const erros: ErroDeCampo[] = [];
  const edicao: Edicao = {};
  const invalido = (campo: string, mensagem: string): void => void erros.push({ campo, mensagem });

  if (entrada.profissionalId !== undefined) {
    const id = lerId(entrada.profissionalId);
    if (id === undefined) invalido('profissionalId', 'Informe o profissional.');
    else edicao.profissionalId = id;
  }
  if (entrada.servicoIds !== undefined) {
    const ids = lerServicos(entrada.servicoIds);
    if (ids === undefined) {
      invalido('servicoIds', `Informe de 1 a ${MAXIMO_SERVICOS} serviços, sem repetição.`);
    } else edicao.servicoIds = ids;
  }
  if (entrada.inicio !== undefined) {
    const inicio = lerInstante(entrada.inicio);
    if (inicio === undefined) {
      invalido('inicio', 'Informe data e hora com fuso, em minuto inteiro (ISO 8601).');
    } else edicao.inicio = inicio;
  }
  if (entrada.observacoes !== undefined) {
    const texto = lerTextoLivre(entrada.observacoes);
    if (texto === undefined) invalido('observacoes', 'Observações devem ser um texto.');
    else edicao.observacoes = texto;
  }
  if (erros.length > 0) throw new DadosAgendamentoInvalidosError(erros);

  if (passaDoLimite(edicao.observacoes ?? null, MAXIMO_OBSERVACOES)) {
    const mensagem = `As observações têm no máximo ${MAXIMO_OBSERVACOES} caracteres.`;
    throw new RegraVioladaError(mensagem, [{ campo: 'observacoes', mensagem }]);
  }
  return edicao;
}

/** Só agendado ou confirmado, até o início (R6). Leia o relógio depois das travas. */
export function conferirEditavel(status: StatusAgendamento, inicio: Date, agora: Date): void {
  const recusa = (campo: string, mensagem: string) =>
    new RegraVioladaError(mensagem, [{ campo, mensagem }]);
  if (status !== 'agendado' && status !== 'confirmado') {
    throw recusa('status', 'Este agendamento não pode mais ser alterado.');
  }
  if (inicio <= agora) throw recusa('inicio', 'O horário do agendamento já começou.');
}

interface ItemCopiado {
  servicoId: string;
  nome: string;
  precoCentavos: number;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
}

export interface AgendamentoEditavel {
  profissionalId: string;
  inicio: Date;
  observacoes: string | null;
  itens: ItemCopiado[];
}

export interface Comparacao {
  profissionalId: string;
  inicio: Date;
  observacoes: string | null;
  /** Conservam a cópia de preço e duração. */
  mantidos: ItemCopiado[];
  /** Ids de serviço dos itens que saem. */
  removidos: string[];
  /** Ids de serviço que entram com os valores vigentes, na ordem pedida. */
  novos: string[];
  mudouProfissional: boolean;
  /** O INÍCIO mudou (R16): só o fim mudar não conta. */
  mudouHorario: boolean;
  campos: CampoEditado[];
}

/** O estado pedido contra o salvo; `campos` vazio = nada a gravar. */
export function compararEdicao(atual: AgendamentoEditavel, edicao: Edicao): Comparacao {
  const profissionalId = edicao.profissionalId ?? atual.profissionalId;
  const inicio = edicao.inicio ?? atual.inicio;
  const observacoes = edicao.observacoes === undefined ? atual.observacoes : edicao.observacoes;
  const salvos = atual.itens.map((item) => item.servicoId);
  const pedidos = edicao.servicoIds ?? salvos;
  const mantidos = atual.itens.filter((item) => pedidos.includes(item.servicoId));
  const removidos = salvos.filter((id) => !pedidos.includes(id));
  const novos = pedidos.filter((id) => !salvos.includes(id));
  const mudouProfissional = profissionalId !== atual.profissionalId;
  const mudouHorario = inicio.getTime() !== atual.inicio.getTime();
  const mudancas: [CampoEditado, boolean][] = [
    ['profissionalId', mudouProfissional],
    ['servicos', removidos.length > 0 || novos.length > 0],
    ['inicio', mudouHorario],
    ['observacoes', observacoes !== atual.observacoes],
  ];
  return {
    profissionalId,
    inicio,
    observacoes,
    mantidos,
    removidos,
    novos,
    mudouProfissional,
    mudouHorario,
    campos: mudancas.filter(([, mudou]) => mudou).map(([campo]) => campo),
  };
}

export interface Exigencias {
  profissionalAtivo: boolean;
  /** Serviços que o profissional precisa executar. */
  executar: string[];
  /** Jornada e exceções. */
  jornada: boolean;
  inicioNoFuturo: boolean;
}

/**
 * O que a mudança precisa conferir. Só observações não confere nada (funciona sobre uma folga, R15);
 * fim menor com o mesmo início e profissional não confere jornada.
 */
export function exigencias({
  mudouProfissional,
  mudouHorario,
  fimAumentou,
  novos,
  todos,
}: {
  mudouProfissional: boolean;
  mudouHorario: boolean;
  fimAumentou: boolean;
  novos: string[];
  todos: string[];
}): Exigencias {
  const ocupaOutroLugar = mudouProfissional || mudouHorario || fimAumentou;
  return {
    profissionalAtivo: ocupaOutroLugar,
    executar: mudouProfissional ? todos : novos,
    jornada: ocupaOutroLugar,
    inicioNoFuturo: mudouHorario,
  };
}
