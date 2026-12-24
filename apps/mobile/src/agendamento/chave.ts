/**
 * Chave de idempotência da tentativa. Não é segredo: só precisa ser única por barbearia e conta, no
 * formato aceito pela API (`^[A-Za-z0-9._-]{8,64}$`). Sem `crypto`, que o app não tem.
 */
export function gerarChave(): string {
  const sorteio = (): string => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${Date.now().toString(36)}-${sorteio()}${sorteio()}`;
}
