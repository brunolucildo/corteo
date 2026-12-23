const FORMATO = /^\d{4}-\d{2}-\d{2}$/;
export const NASCIMENTO_MINIMO = '1900-01-01';

/** Data de calendário `AAAA-MM-DD` entre 1900-01-01 e `hoje` (a data local da barbearia). */
export function lerDataDeNascimento(valor: unknown, hoje: string): string | undefined {
  if (typeof valor !== 'string' || !FORMATO.test(valor)) return undefined;
  const instante = new Date(`${valor}T00:00:00Z`);
  // `Date` transforma 30/02 em março: só vale se a data voltar igual.
  if (Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== valor) {
    return undefined;
  }
  return valor >= NASCIMENTO_MINIMO && valor <= hoje ? valor : undefined;
}
