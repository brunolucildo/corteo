/** Procura o código SQLSTATE e a restrição na cadeia de `cause` (o Drizzle embrulha o erro do `pg`). */
function violaRestricao(
  erro: unknown,
  codigo: string,
  restricao: string,
  profundidade = 0,
): boolean {
  if (profundidade > 4 || typeof erro !== 'object' || erro === null) return false;
  const { code, constraint, cause } = erro as {
    code?: unknown;
    constraint?: unknown;
    cause?: unknown;
  };
  if (code === codigo && constraint === restricao) return true;
  return violaRestricao(cause, codigo, restricao, profundidade + 1);
}

export function violaRestricaoUnica(erro: unknown, restricao: string): boolean {
  return violaRestricao(erro, '23505', restricao);
}

/** Restrição `EXCLUDE` (intervalos sobrepostos). */
export function violaRestricaoDeExclusao(erro: unknown, restricao: string): boolean {
  return violaRestricao(erro, '23P01', restricao);
}
