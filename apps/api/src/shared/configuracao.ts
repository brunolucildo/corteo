/** Tamanho mínimo, em bytes, dos segredos de assinatura (`JWT_SEGREDO`, `LIMITE_SEGREDO`). */
export const TAMANHO_MINIMO_SEGREDO_BYTES = 32;

export const SEGREDOS_OBRIGATORIOS = ['JWT_SEGREDO', 'LIMITE_SEGREDO'] as const;

/**
 * Falha cedo (em `main.ts`, não no `AppModule`) se algum segredo faltar ou for curto demais. A
 * mensagem cita só o NOME da variável, nunca o valor.
 */
export function validarSegredos(env: NodeJS.ProcessEnv): void {
  const problemas: string[] = [];
  for (const nome of SEGREDOS_OBRIGATORIOS) {
    const valor = env[nome];
    if (valor === undefined || valor.trim() === '') {
      problemas.push(`${nome} não definida`);
    } else if (/^<.*>$/s.test(valor.trim())) {
      problemas.push(`${nome} ainda está no formato placeholder <...>`);
    } else if (Buffer.byteLength(valor, 'utf8') < TAMANHO_MINIMO_SEGREDO_BYTES) {
      problemas.push(`${nome} com menos de ${TAMANHO_MINIMO_SEGREDO_BYTES} bytes`);
    }
  }
  if (problemas.length > 0) {
    throw new Error(
      `Configuração de segredos inválida: ${problemas.join('; ')} (veja .env.example).`,
    );
  }
}

/**
 * `TRUST_PROXY`: ausente/`false` → desligado (padrão); `true` → confia em todos os saltos; inteiro
 * positivo → confia nesse número de proxies à frente da API. Qualquer outro valor derruba o boot,
 * para não ligar a confiança por engano.
 */
export function lerTrustProxy(env: NodeJS.ProcessEnv): boolean | number {
  const bruto = env['TRUST_PROXY']?.trim().toLowerCase();
  if (bruto === undefined || bruto === '' || bruto === 'false') return false;
  if (bruto === 'true') return true;
  if (/^[1-9][0-9]{0,2}$/.test(bruto)) return Number(bruto);
  throw new Error(
    'Configuração inválida: TRUST_PROXY deve ser false, true ou um inteiro positivo.',
  );
}
