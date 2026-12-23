/** Procura o código SQLSTATE e a restrição na cadeia de `cause` (o Drizzle embrulha o erro do `pg`). */
export function violaRestricaoUnica(erro: unknown, restricao: string, profundidade = 0): boolean {
  if (profundidade > 4 || typeof erro !== 'object' || erro === null) return false;
  const { code, constraint, cause } = erro as {
    code?: unknown;
    constraint?: unknown;
    cause?: unknown;
  };
  if (code === '23505' && constraint === restricao) return true;
  return violaRestricaoUnica(cause, restricao, profundidade + 1);
}
