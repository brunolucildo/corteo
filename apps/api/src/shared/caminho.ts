/** Caminho da requisição sem query string (que pode conter dados pessoais). */
export function caminhoSemQuery(url: string): string {
  const indice = url.indexOf('?');
  return indice === -1 ? url : url.slice(0, indice);
}
