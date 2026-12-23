import type { DadosServico, MudancaServico, Servico } from '@corteo/cliente-api';
import { lerReais, textoDeCentavos } from './dinheiro';

/** Tetos do domínio na API; repetidos aqui só para a mensagem sair em reais e junto do campo. */
const PRECO_MAXIMO_CENTAVOS = 10_000_000;
const MINUTOS_MAXIMOS = 1440;

export const CAMPOS = [
  'nome',
  'descricao',
  'categoriaId',
  'preco',
  'duracao',
  'adicional',
  'intervalo',
] as const;
export type Campo = (typeof CAMPOS)[number];
export type Valores = Record<Campo, string>;
export type Erros = Partial<Record<Campo, string>>;

export const CAMPO_DA_API: Record<string, Campo> = {
  nome: 'nome',
  descricao: 'descricao',
  categoriaId: 'categoriaId',
  precoCentavos: 'preco',
  duracaoMinutos: 'duracao',
  tempoAdicionalMinutos: 'adicional',
  intervaloInicioMinutos: 'intervalo',
};

export function valoresIniciais(servico: Servico | null): Valores {
  return {
    nome: servico?.nome ?? '',
    descricao: servico?.descricao ?? '',
    categoriaId: servico?.categoria.id ?? '',
    preco: servico ? textoDeCentavos(servico.precoCentavos) : '',
    duracao: servico ? String(servico.duracaoMinutos) : '',
    adicional: servico ? String(servico.tempoAdicionalMinutos) : '0',
    intervalo: servico ? String(servico.intervaloInicioMinutos) : '15',
  };
}

function lerMinutos(texto: string, minimo: number): number | null {
  if (!/^\d+$/.test(texto.trim())) return null;
  const minutos = Number(texto.trim());
  return minutos >= minimo && minutos <= MINUTOS_MAXIMOS ? minutos : null;
}

/** Valida o formulário; devolve o corpo da API ou os erros por campo. */
export function lerFormulario(valores: Valores): { dados: DadosServico } | { erros: Erros } {
  const erros: Erros = {};
  const nome = valores.nome.trim();
  if (nome === '') erros.nome = 'Informe o nome do serviço.';
  if (valores.categoriaId === '') erros.categoriaId = 'Escolha uma categoria.';
  const preco = lerReais(valores.preco);
  if (preco === null) erros.preco = 'Informe o preço em reais, como 45,00.';
  else if (preco > PRECO_MAXIMO_CENTAVOS) erros.preco = 'O preço máximo é R$ 100.000,00.';
  const duracao = lerMinutos(valores.duracao, 1);
  if (duracao === null) erros.duracao = `Informe a duração em minutos, de 1 a ${MINUTOS_MAXIMOS}.`;
  const adicional = lerMinutos(valores.adicional, 0);
  if (adicional === null) {
    erros.adicional = `Informe o tempo adicional em minutos, de 0 a ${MINUTOS_MAXIMOS}.`;
  }
  const intervalo = lerMinutos(valores.intervalo, 1);
  if (intervalo === null) {
    erros.intervalo = `Informe o intervalo em minutos, de 1 a ${MINUTOS_MAXIMOS}.`;
  }
  if (
    Object.keys(erros).length > 0 ||
    preco === null ||
    duracao === null ||
    adicional === null ||
    intervalo === null
  ) {
    return { erros };
  }
  const descricao = valores.descricao.trim();
  return {
    dados: {
      nome,
      descricao: descricao === '' ? null : descricao,
      categoriaId: valores.categoriaId,
      precoCentavos: preco,
      duracaoMinutos: duracao,
      tempoAdicionalMinutos: adicional,
      intervaloInicioMinutos: intervalo,
    },
  };
}

/** Só o que difere do serviço atual. */
export function alteracoes(atual: Servico, dados: DadosServico): MudancaServico {
  const antes: DadosServico = {
    nome: atual.nome,
    descricao: atual.descricao,
    categoriaId: atual.categoria.id,
    precoCentavos: atual.precoCentavos,
    duracaoMinutos: atual.duracaoMinutos,
    tempoAdicionalMinutos: atual.tempoAdicionalMinutos,
    intervaloInicioMinutos: atual.intervaloInicioMinutos,
  };
  return Object.fromEntries(
    Object.entries(dados).filter(([campo, valor]) => antes[campo as keyof DadosServico] !== valor),
  );
}
