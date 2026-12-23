const FORMATO = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/;
const REPETIDO = /^(\d)\1{10}$/;

function digitoVerificador(base: string): number {
  const soma = [...base].reduce((total, n, i) => total + Number(n) * (base.length + 1 - i), 0);
  return ((soma * 10) % 11) % 10;
}

/** CPF em 11 dígitos; `undefined` se o formato ou os dígitos verificadores não conferem. */
export function normalizarCpf(valor: unknown): string | undefined {
  if (typeof valor !== 'string' || !FORMATO.test(valor.trim())) return undefined;
  const cpf = valor.replace(/\D/g, '');
  if (REPETIDO.test(cpf)) return undefined;
  const confere = [9, 10].every(
    (posicao) => digitoVerificador(cpf.slice(0, posicao)) === Number(cpf[posicao]),
  );
  return confere ? cpf : undefined;
}

/** Forma exibida em listas: só os dois últimos dígitos. */
export function mascararCpf(cpf: string): string {
  return `***.***.***-${cpf.slice(-2)}`;
}
