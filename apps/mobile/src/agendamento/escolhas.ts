import type { AgendamentoDetalhado, Profissional, Servico } from '@corteo/cliente-api';

export const QUALQUER = 'qualquer';
export const MAXIMO_SERVICOS = 20;
export const MAXIMO_OBSERVACOES = 300;

export interface ProfissionalEscolhido {
  /** Um id ou "qualquer". */
  id: string;
  nome: string;
  /** O que ele executa; `null` em "qualquer profissional". */
  servicoIds: string[] | null;
}

export interface Horario {
  /** Instante UTC enviado à API. */
  inicio: string;
  /** Hora local da barbearia, pronta, vinda da API. */
  hora: string;
  data: string;
  fuso: string;
}

export interface Confirmado {
  agendamento: AgendamentoDetalhado;
  data: string;
  hora: string;
  fuso: string;
}

export interface Escolhas {
  servicos: Servico[];
  profissional: ProfissionalEscolhido | null;
  /** Primeiro dia da janela, como a API informou. */
  hoje: string | null;
  /** `null`: hoje. */
  data: string | null;
  horario: Horario | null;
  observacoes: string;
  /** Recado de uma recusa do servidor, mostrado no passo que a resolve. */
  aviso: string | null;
  /** Conteúdos enviados sem resposta: cada um pode ter criado um agendamento. */
  incertos: string[];
  confirmado: Confirmado | null;
}

export const ESCOLHAS_INICIAIS: Escolhas = {
  servicos: [],
  profissional: null,
  hoje: null,
  data: null,
  horario: null,
  observacoes: '',
  aviso: null,
  incertos: [],
  confirmado: null,
};

export type Acao =
  | { tipo: 'alternar_servico'; servico: Servico }
  /** O catálogo recarregado: sai o que deixou de existir e o resto é atualizado. */
  | { tipo: 'catalogo'; servicos: Servico[] }
  | { tipo: 'profissional'; profissional: ProfissionalEscolhido | null }
  | { tipo: 'hoje'; hoje: string }
  | { tipo: 'data'; data: string }
  /** A janela venceu (virada do dia): recomeça do hoje da API. */
  | { tipo: 'janela_vencida' }
  | { tipo: 'horario'; horario: Horario | null }
  | { tipo: 'observacoes'; texto: string }
  | { tipo: 'aviso'; aviso: string | null }
  /** `duvida`: o envio desse conteúdo ficou sem resposta; `false`: ela chegou. */
  | { tipo: 'incerto'; conteudo: string; duvida: boolean }
  /** Recusa que chegou com o resumo já fechado; `inicio`: o horário que ela derrubou. */
  | { tipo: 'recusa_tardia'; aviso: string; inicio: string | null }
  | { tipo: 'confirmado'; confirmado: Confirmado };

/** Quem não faz todos os serviços deixa de estar escolhido; o horário sempre é refeito. */
function comServicos(estado: Escolhas, servicos: Servico[]): Escolhas {
  const executa = estado.profissional?.servicoIds;
  const serve = !executa || servicos.every((s) => executa.includes(s.id));
  return {
    ...estado,
    servicos,
    profissional: serve ? estado.profissional : null,
    horario: null,
  };
}

export function reduzir(estado: Escolhas, acao: Acao): Escolhas {
  switch (acao.tipo) {
    case 'alternar_servico': {
      const { id } = acao.servico;
      const marcado = estado.servicos.some((s) => s.id === id);
      if (!marcado && estado.servicos.length >= MAXIMO_SERVICOS) return estado;
      const servicos = marcado
        ? estado.servicos.filter((s) => s.id !== id)
        : [...estado.servicos, acao.servico];
      return { ...comServicos(estado, servicos), aviso: null };
    }
    case 'catalogo': {
      const atuais = new Map(acao.servicos.map((s) => [s.id, s]));
      const servicos = estado.servicos.flatMap((s) => atuais.get(s.id) ?? []);
      return servicos.length === estado.servicos.length
        ? { ...estado, servicos }
        : comServicos(estado, servicos);
    }
    case 'profissional':
      return acao.profissional?.id === estado.profissional?.id
        ? estado
        : {
            ...estado,
            profissional: acao.profissional,
            horario: null,
            // Só a escolha da pessoa apaga o recado; perder a escolha é o que ele explica.
            aviso: acao.profissional ? null : estado.aviso,
          };
    case 'hoje':
      return estado.hoje === acao.hoje ? estado : { ...estado, hoje: acao.hoje };
    case 'data':
      return { ...estado, data: acao.data, horario: null, aviso: null };
    case 'janela_vencida':
      return { ...estado, hoje: null, data: null, horario: null };
    case 'horario':
      return { ...estado, horario: acao.horario, aviso: null };
    case 'observacoes':
      return { ...estado, observacoes: acao.texto };
    case 'aviso':
      return { ...estado, aviso: acao.aviso };
    case 'incerto': {
      const outros = estado.incertos.filter((c) => c !== acao.conteudo);
      return { ...estado, incertos: acao.duvida ? [...outros, acao.conteudo] : outros };
    }
    case 'recusa_tardia':
      return {
        ...estado,
        aviso: acao.aviso,
        horario: estado.horario?.inicio === acao.inicio ? null : estado.horario,
      };
    case 'confirmado':
      return { ...estado, confirmado: acao.confirmado, aviso: null, incertos: [] };
  }
}

/** Soma dos serviços, sem o tempo adicional (que é da agenda, não do atendimento). */
export function totais(itens: { precoCentavos: number; duracaoMinutos: number }[]) {
  return {
    precoCentavos: itens.reduce((soma, i) => soma + i.precoCentavos, 0),
    duracaoMinutos: itens.reduce((soma, i) => soma + i.duracaoMinutos, 0),
  };
}

/** Quem executa TODOS os serviços (a consulta da API filtra um só). */
export function queExecutam(profissionais: Profissional[], servicoIds: string[]): Profissional[] {
  return profissionais.filter((p) => {
    const executa = new Set(p.servicos.map((s) => s.id));
    return servicoIds.every((id) => executa.has(id));
  });
}

/** Caracteres como a API conta: normalizado, sem as bordas e por ponto de código. */
export const contarCaracteres = (texto: string): number =>
  [...texto.normalize('NFC').trim()].length;
