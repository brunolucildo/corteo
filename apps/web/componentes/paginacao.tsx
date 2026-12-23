import Link from 'next/link';

/** Lê `?pagina=`; valor inválido vira 1. */
export function lerPagina(valor: string | null): number {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= 1 && numero <= 1_000_000 ? numero : 1;
}

export const contarPaginas = (dados: { total: number; tamanho: number }): number =>
  Math.max(1, Math.ceil(dados.total / dados.tamanho));

interface Propriedades {
  pagina: number;
  totalPaginas: number;
  rotulo: string;
  hrefDe: (pagina: number) => string;
}

export function Paginacao({ pagina, totalPaginas, rotulo, hrefDe }: Propriedades) {
  if (totalPaginas <= 1 && pagina <= 1) return null;
  return (
    <nav className="paginacao" aria-label={rotulo}>
      {pagina > 1 ? (
        <Link href={hrefDe(Math.min(pagina - 1, totalPaginas))}>Página anterior</Link>
      ) : (
        <span />
      )}
      <p>
        Página {pagina} de {totalPaginas}
      </p>
      {pagina < totalPaginas ? <Link href={hrefDe(pagina + 1)}>Próxima página</Link> : <span />}
    </nav>
  );
}
