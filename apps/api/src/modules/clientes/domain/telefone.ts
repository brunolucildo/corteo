const PONTUACAO = /[\s().-]/g;
const COM_CODIGO_DO_PAIS = /^\+\d{8,15}$/;
/** Sem `+`: número brasileiro com DDD (que não começa com zero). */
const BRASILEIRO = /^[1-9]\d{9,10}$/;
const BUSCA_DE_TELEFONE = /^[\d\s()+.-]+$/;
const MINIMO_DE_DIGITOS_NA_BUSCA = 3;

/** Telefone em E.164; `undefined` se não for reconhecido. */
export function normalizarTelefone(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpo = valor.replace(PONTUACAO, '');
  if (COM_CODIGO_DO_PAIS.test(limpo)) return limpo;
  return BRASILEIRO.test(limpo) ? `+55${limpo}` : undefined;
}

/** Dígitos a procurar no telefone; `undefined` quando o texto buscado não parece um telefone. */
export function digitosDeBuscaPorTelefone(busca: string): string | undefined {
  if (!BUSCA_DE_TELEFONE.test(busca)) return undefined;
  const digitos = busca.replace(/\D/g, '');
  return digitos.length >= MINIMO_DE_DIGITOS_NA_BUSCA ? digitos : undefined;
}
