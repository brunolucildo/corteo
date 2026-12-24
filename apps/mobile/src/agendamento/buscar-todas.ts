import type { Resultado } from '@corteo/cliente-api';

export const TAMANHO_DA_PAGINA = 100;

/** As listas paginam: sem buscar todas as páginas, itens sumiriam em silêncio. */
export async function buscarTodas<T>(
  buscar: (pagina: number) => Promise<Resultado<{ itens: T[]; total: number }>>,
): Promise<Resultado<T[]>> {
  const itens: T[] = [];
  for (let pagina = 1; ; pagina++) {
    const resultado = await buscar(pagina);
    if (!resultado.ok) return resultado;
    itens.push(...resultado.dados.itens);
    if (itens.length >= resultado.dados.total || resultado.dados.itens.length === 0) {
      return { ok: true, dados: itens };
    }
  }
}
