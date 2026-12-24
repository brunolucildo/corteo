// Catálogo, horários e criação falsos do fluxo de agendamento. Só dados fictícios.
import { fireEvent, screen } from 'expo-router/testing-library';
import { abrirApp, entrar, json, type Chamada, type Rota, tocar } from './apoio';

export const HOJE = '2027-01-05';
export const FUSO = 'America/Sao_Paulo';

export function servico(
  id: string,
  nome: string,
  precoCentavos = 4500,
  duracaoMinutos = 30,
  categoria = 'Cabelo',
) {
  return {
    id,
    nome,
    descricao: null,
    categoria: { id: `cat-${categoria}`, nome: categoria },
    precoCentavos,
    duracaoMinutos,
    tempoAdicionalMinutos: 10,
    intervaloInicioMinutos: 15,
    ativo: true,
    criadoEm: '2027-01-01T00:00:00.000Z',
    atualizadoEm: '2027-01-01T00:00:00.000Z',
  };
}

export const CORTE = servico('s-corte', 'Corte', 4500, 30);
export const BARBA = servico('s-barba', 'Barba', 3050, 20, 'Barba');

export function profissional(id: string, nomeExibicao: string, servicos: { id: string }[]) {
  return {
    id,
    nomeExibicao,
    ativo: true,
    servicos: servicos.map((s) => ({ id: s.id, nome: s.id, ativo: true })),
    criadoEm: '2027-01-01T00:00:00.000Z',
    atualizadoEm: '2027-01-01T00:00:00.000Z',
  };
}

export const ANA = profissional('p-ana', 'Ana Fictícia', [CORTE, BARBA]);
export const BIA = profissional('p-bia', 'Bia Fictícia', [CORTE]);

export const pagina =
  <T>(itens: T[]): Rota =>
  () =>
    json({ itens, pagina: 1, tamanho: 100, total: itens.length });

/** Hora local de São Paulo (UTC-3) como a API a devolve. */
export const inicioDe = (data: string, hora: string) => ({
  inicio: new Date(`${data}T${hora}:00-03:00`).toISOString(),
  hora,
});

export function horarios(
  horas: string[] = ['10:00', '10:15'],
  proximoDiaDisponivel: string | null = null,
): Rota {
  return ({ consulta }) => {
    const data = consulta['data'] ?? HOJE;
    return json({
      data,
      fuso: FUSO,
      inicios: horas.map((hora) => inicioDe(data, hora)),
      proximoDiaDisponivel,
    });
  };
}

/** A resposta de `POST /v1/agendamentos` para o corpo enviado. */
export function agendado(extra: Record<string, unknown> = {}): Rota {
  return (chamada) => {
    const corpo = JSON.parse(chamada.corpo) as { inicio: string; servicoIds: string[] };
    const catalogo = [CORTE, BARBA];
    return json(
      {
        id: 'ag-1',
        inicio: corpo.inicio,
        fim: corpo.inicio,
        status: 'agendado',
        origem: 'cliente',
        cliente: { nome: 'Pessoa Ficticia' },
        profissional: { id: 'p-bia', nome: 'Bia Fictícia' },
        itens: corpo.servicoIds.map((id) => {
          const s = catalogo.find((item) => item.id === id)!;
          return {
            servicoId: id,
            nome: s.nome,
            precoCentavos: s.precoCentavos,
            duracaoMinutos: s.duracaoMinutos,
            tempoAdicionalMinutos: s.tempoAdicionalMinutos,
          };
        }),
        criadoEm: '2027-01-05T12:00:00.000Z',
        atualizadoEm: '2027-01-05T12:00:00.000Z',
        observacoes: null,
        historico: [],
        ...extra,
      },
      201,
    );
  };
}

/** As rotas do fluxo, para `simularApi`. */
export function rotasDoFluxo(extra: Record<string, Rota> = {}): Record<string, Rota> {
  return {
    'GET /v1/servicos': pagina([BARBA, CORTE]),
    'GET /v1/profissionais': pagina([ANA, BIA]),
    'GET /v1/agendamentos/horarios-disponiveis': horarios(),
    'POST /v1/agendamentos': agendado(),
    ...extra,
  };
}

export const envios = (chamadas: Chamada[]) =>
  chamadas.filter((c) => c.metodo === 'POST' && c.caminho === '/v1/agendamentos');

export const consultas = (chamadas: Chamada[]) =>
  chamadas.filter((c) => c.caminho === '/v1/agendamentos/horarios-disponiveis');

export async function marcar(papel: 'checkbox' | 'radio', nome: string | RegExp) {
  await fireEvent.press(await screen.findByRole(papel, { name: nome }));
}

export async function abrirFluxo() {
  await abrirApp();
  await entrar();
  await tocar('Agendar horário');
  await screen.findByRole('checkbox', { name: /Corte/ });
}

export async function ateProfissional(servicos: (string | RegExp)[] = [/Corte/]) {
  await abrirFluxo();
  for (const nome of servicos) await marcar('checkbox', nome);
  await tocar('Continuar');
}

export async function ateHorario(quem: string = 'Qualquer profissional') {
  await ateProfissional();
  await marcar('radio', quem);
  await tocar('Continuar');
}

export async function ateResumo(hora = '10:00') {
  await ateHorario();
  await marcar('radio', hora);
  await tocar('Continuar');
  await screen.findByRole('button', { name: 'Confirmar agendamento' });
}
