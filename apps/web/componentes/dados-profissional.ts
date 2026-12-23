import type { MudancaProfissional, Profissional, Resultado } from '@corteo/cliente-api';

/** Teto do domínio na API; repetido aqui para a mensagem sair junto do campo. */
export const SERVICOS_MAXIMOS = 200;

export interface DadosFormularioProfissional {
  nomeExibicao: string;
  servicoIds: string[];
}

export interface OpcaoServico {
  id: string;
  nome: string;
  ativo: boolean;
}

/** Percorre as páginas até o fim (os seletores precisam de todos os itens). */
export async function lerTodasAsPaginas<T>(
  buscarPagina: (pagina: number) => Promise<Resultado<{ itens: T[]; total: number }>>,
): Promise<Resultado<T[]>> {
  const itens: T[] = [];
  for (let pagina = 1; ; pagina++) {
    const resultado = await buscarPagina(pagina);
    if (!resultado.ok) return resultado;
    itens.push(...resultado.dados.itens);
    if (resultado.dados.itens.length === 0 || itens.length >= resultado.dados.total) {
      return { ok: true, dados: itens };
    }
  }
}

/**
 * Serviços ativos da barbearia mais os do profissional que não estão entre eles: estão inativos
 * (mesmo que desativados depois da abertura da tela) e podem ser mantidos.
 */
export function opcoesDeServico(
  ativos: readonly OpcaoServico[],
  doProfissional: readonly OpcaoServico[],
): OpcaoServico[] {
  const conhecidos = new Set(ativos.map((servico) => servico.id));
  const inativos = doProfissional
    .filter((servico) => !conhecidos.has(servico.id))
    .map((servico) => ({ ...servico, ativo: false }));
  return [...ativos, ...inativos].map(({ id, nome, ativo }) => ({ id, nome, ativo }));
}

export const nomeDoServico = ({ nome, ativo }: { nome: string; ativo: boolean }): string =>
  ativo ? nome : `${nome} (inativo)`;

/** Só o que difere do profissional atual; a ordem dos serviços não conta. */
export function alteracoesDoProfissional(
  atual: Profissional,
  dados: DadosFormularioProfissional,
): MudancaProfissional {
  const antes = new Set(atual.servicos.map((servico) => servico.id));
  const mesmosServicos =
    antes.size === dados.servicoIds.length && dados.servicoIds.every((id) => antes.has(id));
  return {
    ...(dados.nomeExibicao === atual.nomeExibicao ? {} : { nomeExibicao: dados.nomeExibicao }),
    ...(mesmosServicos ? {} : { servicoIds: dados.servicoIds }),
  };
}
