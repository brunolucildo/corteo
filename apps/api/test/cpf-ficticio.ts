// CPFs FICTÍCIOS para teste: base aleatória com dígitos verificadores calculados. Nunca use CPF real.
import { randomInt } from 'node:crypto';

function digito(base: string): number {
  const soma = [...base].reduce((total, n, i) => total + Number(n) * (base.length + 1 - i), 0);
  return ((soma * 10) % 11) % 10;
}

/** 11 dígitos válidos, sem pontuação. */
export function gerarCpf(): string {
  let base: string;
  do base = String(randomInt(0, 1_000_000_000)).padStart(9, '0');
  while (/^(\d)\1{8}$/.test(base));
  const primeiro = digito(base);
  return `${base}${primeiro}${digito(`${base}${primeiro}`)}`;
}

export const pontuarCpf = (cpf: string): string =>
  `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
