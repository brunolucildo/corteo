import type {
  Agenda,
  Agendamento,
  ErroApi,
  EventoTempoReal,
  MudancaAgendamento,
} from '@corteo/cliente-api';
import { mensagemGeral } from '../../sessao/mensagens';
import { formatarData, somarDias } from '../horarios';

// Lógica pura da agenda. Toda hora é a da barbearia: instantes passam por `Intl` com o fuso da
// resposta (nunca o do navegador) e datas `AAAA-MM-DD` são só calendário.

export type Visao = 'dia' | 'semana' | 'mes';
export type Status = Agendamento['status'];

export const NOMES_DOS_STATUS: Record<Status, string> = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  em_atendimento: 'Em atendimento',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
  cliente_ausente: 'Cliente ausente',
};

export const nomeDoStatus = (status: string): string =>
  NOMES_DOS_STATUS[status as Status] ?? status;

export const NOMES_DOS_INDISPONIVEIS = {
  intervalo: 'Intervalo',
  folga: 'Folga',
  ferias: 'Férias',
  ausencia: 'Ausência',
  bloqueio: 'Bloqueio',
} as const;

export const HORARIO_INDISPONIVEL = 'Horário indisponível. Escolha outro horário.';

const formatos = new Map<string, Intl.DateTimeFormat>();

function formatoDoFuso(fuso: string): Intl.DateTimeFormat {
  let formato = formatos.get(fuso);
  if (!formato) {
    formato = new Intl.DateTimeFormat('en-CA', {
      timeZone: fuso,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatos.set(fuso, formato);
  }
  return formato;
}

/** Data, hora e minutos desde a meia-noite, no fuso da barbearia. */
export function local(instante: string, fuso: string) {
  const partes = Object.fromEntries(
    formatoDoFuso(fuso)
      .formatToParts(new Date(instante))
      .map((parte) => [parte.type, parte.value]),
  );
  const hora = `${partes['hour']}:${partes['minute']}`;
  return {
    data: `${partes['year']}-${partes['month']}-${partes['day']}`,
    hora,
    minutos: minutosDe(hora),
  };
}

export function minutosDe(hora: string): number {
  const [h, m] = hora.split(':');
  return Number(h) * 60 + Number(m);
}

export function horaDeMinutos(minutos: number): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${dois(Math.floor(minutos / 60))}:${dois(minutos % 60)}`;
}

/** `10/01/2027 às 10:00`, no fuso da barbearia. */
export function dataHora(instante: string, fuso: string): string {
  const { data, hora } = local(instante, fuso);
  return `${formatarData(data)} às ${hora}`;
}

export const nomesDosServicos = (itens: { nome: string }[]): string =>
  itens.map((item) => item.nome).join(', ');

// Estado na URL: só visão, data, filtros e o agendamento aberto (nada pessoal).

export interface EstadoDaUrl {
  visao: Visao;
  /** `null`: hoje, segundo a API. */
  data: string | null;
  profissionalId: string;
  servicoId: string;
  status: Status | '';
  agendamento: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ehData = (valor: string): boolean =>
  /^20\d\d-\d\d-\d\d$/.test(valor) &&
  !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)) &&
  new Date(`${valor}T00:00:00Z`).toISOString().startsWith(valor);

export function lerEstadoDaUrl(parametros: { get(nome: string): string | null }): EstadoDaUrl {
  const visao = parametros.get('visao');
  const data = parametros.get('data') ?? '';
  const status = parametros.get('status') ?? '';
  const id = (nome: string) => {
    const valor = parametros.get(nome) ?? '';
    return UUID.test(valor) ? valor : '';
  };
  return {
    visao: visao === 'semana' || visao === 'mes' ? visao : 'dia',
    data: ehData(data) ? data : null,
    profissionalId: id('profissionalId'),
    servicoId: id('servicoId'),
    status: status in NOMES_DOS_STATUS ? (status as Status) : '',
    agendamento: id('agendamento') || null,
  };
}

export function urlDaAgenda(estado: Partial<EstadoDaUrl>): string {
  const parametros = new URLSearchParams();
  if (estado.visao && estado.visao !== 'dia') parametros.set('visao', estado.visao);
  if (estado.data) parametros.set('data', estado.data);
  if (estado.profissionalId) parametros.set('profissionalId', estado.profissionalId);
  if (estado.servicoId) parametros.set('servicoId', estado.servicoId);
  if (estado.status) parametros.set('status', estado.status);
  if (estado.agendamento) parametros.set('agendamento', estado.agendamento);
  const consulta = parametros.toString();
  return consulta === '' ? '/area/agenda' : `/area/agenda?${consulta}`;
}

/** Um passo da visão: dia, semana ou mês (no mês, o dia 1). */
export function mudarPeriodo(data: string, visao: Visao, sentido: 1 | -1): string {
  if (visao !== 'mes') return somarDias(data, sentido * (visao === 'semana' ? 7 : 1));
  const instante = new Date(`${data.slice(0, 7)}-01T00:00:00Z`);
  instante.setUTCMonth(instante.getUTCMonth() + sentido);
  return instante.toISOString().slice(0, 10);
}

/** `2027-01` → `janeiro de 2027`. */
export function nomeDoMes(mes: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${mes}-01T00:00:00Z`));
}

// Filtros de serviço e status (o de profissional vai à API). O que não atende continua ocupando.

export type Filtro = Pick<EstadoDaUrl, 'servicoId' | 'status'>;

/** `agendamento`: mostrar; `ocupado`: ocupa o horário sem dados; `null`: nada a mostrar. */
export function classificar(
  agendamento: Agendamento,
  { servicoId, status }: Filtro,
): 'agendamento' | 'ocupado' | null {
  const atende =
    (status === '' ? agendamento.status !== 'cancelado' : agendamento.status === status) &&
    (servicoId === '' || agendamento.itens.some((item) => item.servicoId === servicoId));
  if (atende) return 'agendamento';
  return agendamento.status === 'cancelado' ? null : 'ocupado';
}

// Linha do tempo de um profissional num dia.

export type DiaDaAgenda = Agenda['profissionais'][number]['dias'][number];
export type TipoIndisponivel = DiaDaAgenda['indisponiveis'][number]['tipo'];

interface Intervalo {
  inicio: number;
  fim: number;
}

export type Trecho = Intervalo &
  (
    | { tipo: 'agendamento'; agendamento: Agendamento }
    | { tipo: 'ocupado' }
    | { tipo: 'indisponivel'; motivo: TipoIndisponivel }
    | { tipo: 'livre' }
  );

/** Início e fim em minutos do dia local; o que passa da meia-noite termina em 24:00. */
export function minutosNoDia(agendamento: Agendamento, fuso: string): Intervalo {
  const inicio = local(agendamento.inicio, fuso);
  const fim = local(agendamento.fim, fuso);
  return { inicio: inicio.minutos, fim: fim.data === inicio.data ? fim.minutos : 1440 };
}

export function subtrair(base: Intervalo[], ocupados: Intervalo[]): Intervalo[] {
  const ordenados = [...ocupados].sort((a, b) => a.inicio - b.inicio);
  return base.flatMap(({ inicio, fim }) => {
    const livres: Intervalo[] = [];
    let cursor = inicio;
    for (const ocupado of ordenados) {
      if (ocupado.fim <= cursor || ocupado.inicio >= fim) continue;
      if (ocupado.inicio > cursor) livres.push({ inicio: cursor, fim: ocupado.inicio });
      cursor = ocupado.fim;
    }
    if (cursor < fim) livres.push({ inicio: cursor, fim });
    return livres;
  });
}

/** Em ordem cronológica. "Livre" desconta todo agendamento não cancelado, filtrado ou não. */
export function trechosDoDia(
  dia: DiaDaAgenda,
  agendamentos: Agendamento[],
  fuso: string,
  filtro: Filtro,
): Trecho[] {
  const doDia = agendamentos.filter((a) => local(a.inicio, fuso).data === dia.data);
  const indisponiveis = dia.indisponiveis.map((i) => ({
    tipo: 'indisponivel' as const,
    motivo: i.tipo,
    inicio: minutosDe(i.inicio),
    fim: minutosDe(i.fim),
  }));
  const marcados: Trecho[] = doDia.flatMap((agendamento): Trecho[] => {
    const tipo = classificar(agendamento, filtro);
    const minutos = minutosNoDia(agendamento, fuso);
    if (tipo === 'agendamento') return [{ tipo, agendamento, ...minutos }];
    return tipo === 'ocupado' ? [{ tipo, ...minutos }] : [];
  });
  const faixas = dia.faixas.map((f) => ({ inicio: minutosDe(f.inicio), fim: minutosDe(f.fim) }));
  const tomados = [
    ...indisponiveis,
    ...doDia.filter((a) => a.status !== 'cancelado').map((a) => minutosNoDia(a, fuso)),
  ];
  const livres = subtrair(faixas, tomados).map((i) => ({ tipo: 'livre' as const, ...i }));
  return [...indisponiveis, ...marcados, ...livres].sort(
    (a, b) => a.inicio - b.inicio || a.fim - b.fim,
  );
}

/** Divide em raias os trechos sobrepostos (ex.: bloqueio criado sobre um agendamento). */
export function comRaias<T extends Intervalo>(
  trechos: T[],
): (T & { raia: number; raias: number })[] {
  const saida: (T & { raia: number; raias: number })[] = [];
  let grupo: (T & { raia: number; raias: number })[] = [];
  let fins: number[] = [];
  let fimDoGrupo = -1;
  const fechar = () => {
    for (const item of grupo) item.raias = fins.length;
    grupo = [];
    fins = [];
  };
  for (const trecho of [...trechos].sort((a, b) => a.inicio - b.inicio || a.fim - b.fim)) {
    if (trecho.inicio >= fimDoGrupo) fechar();
    let raia = fins.findIndex((fim) => fim <= trecho.inicio);
    if (raia < 0) raia = fins.length;
    fins[raia] = trecho.fim;
    fimDoGrupo = Math.max(fimDoGrupo, trecho.fim);
    const item = { ...trecho, raia, raias: 1 };
    grupo.push(item);
    saida.push(item);
  }
  fechar();
  return saida;
}

/** Horas cheias que cobrem tudo o que será desenhado; sem nada, 08:00 às 18:00. */
export function limitesDaGrade(trechos: Intervalo[]): Intervalo {
  if (trechos.length === 0) return { inicio: 480, fim: 1080 };
  return {
    inicio: Math.floor(Math.min(...trechos.map((t) => t.inicio)) / 60) * 60,
    fim: Math.ceil(Math.max(...trechos.map((t) => t.fim)) / 60) * 60,
  };
}

// Atualização ao vivo.

export interface Recorte {
  de: string;
  ate: string;
  profissionalId: string;
}

/** O evento pode mudar o que está na tela? Na abertura da conexão, sempre (não há retomada). */
export function afeta(evento: EventoTempoReal, { de, ate, profissionalId }: Recorte): boolean {
  if (evento.tipo === 'conexao.aberta') return true;
  if (evento.tipo === 'conexao.encerrada') return false;
  if (profissionalId !== '' && evento.profissionalId !== profissionalId) return false;
  const { dataInicio, dataFim } = evento;
  return (
    dataInicio === null || dataInicio === undefined || (dataInicio <= ate && (dataFim ?? de) >= de)
  );
}

// Formulário. Horário: instante escolhido; `''` mantém o atual (edição); `null` ainda não escolhido.

export type Horario = string | null;

/** A hora escolhida só sobrevive à troca para quem está livre nela. */
export function horarioAoTrocarDeProfissional(
  horario: Horario,
  profissionalId: string,
  livres: string[],
): Horario {
  return livres.includes(profissionalId) ? horario : horarioDescartado(horario);
}

/** Uma hora descartada exige nova escolha; "manter" continua "manter". */
export const horarioDescartado = (horario: Horario): Horario => (horario === '' ? '' : null);

/** O filtro da agenda só vale para o bloqueio se o profissional está ativo. */
export function profissionalDoBloqueio(
  profissionais: { id: string; ativo: boolean }[],
  filtrado: string,
): string {
  const ativos = profissionais.filter((p) => p.ativo);
  return (ativos.find((p) => p.id === filtrado) ?? ativos[0])?.id ?? '';
}

export interface CamposDaEdicao {
  servicoIds: string[];
  profissionalId: string;
  /** `null`: manter o horário atual. */
  inicio: string | null;
  observacoes: string;
}

/** Só o que mudou: itens mantidos conservam o preço e o horário pode estar fora da grade. */
export function mudancaDaEdicao(
  atual: Agendamento & { observacoes: string | null },
  campos: CamposDaEdicao,
): MudancaAgendamento {
  const antes = atual.itens.map((item) => item.servicoId);
  const mesmos =
    antes.length === campos.servicoIds.length &&
    campos.servicoIds.every((id) => antes.includes(id));
  const observacoes = campos.observacoes.trim() || null;
  return {
    ...(mesmos ? {} : { servicoIds: campos.servicoIds }),
    ...(campos.profissionalId === atual.profissional.id
      ? {}
      : { profissionalId: campos.profissionalId }),
    ...(campos.inicio === null || Date.parse(campos.inicio) === Date.parse(atual.inicio)
      ? {}
      : { inicio: campos.inicio }),
    ...(observacoes === atual.observacoes ? {} : { observacoes }),
  };
}

export type ErrosDoFormulario = Partial<
  Record<'clienteId' | 'servicoIds' | 'profissionalId' | 'data' | 'inicio' | 'observacoes', string>
>;

/** Separa o que vai junto do campo do que é mensagem geral. */
export function errosDoAgendamento(erro: ErroApi): {
  campos: ErrosDoFormulario;
  geral: string | null;
} {
  if (erro.tipo === 'conflito') return { campos: {}, geral: HORARIO_INDISPONIVEL };
  const campos: ErrosDoFormulario = {};
  let geral: string | null = null;
  if (erro.tipo === 'validacao') {
    for (const { campo, mensagem } of erro.erros) {
      if (/^(clienteId|servicoIds|profissionalId|data|inicio|observacoes)$/.test(campo)) {
        campos[campo as keyof ErrosDoFormulario] ??= mensagem;
      } else geral ??= mensagem;
    }
  }
  if (geral === null && Object.keys(campos).length === 0) geral = mensagemGeral(erro);
  return { campos, geral };
}
