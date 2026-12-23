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

export const ADAPTADORES_EMAIL = ['captura', 'resend'] as const;
export type AdaptadorEmail = (typeof ADAPTADORES_EMAIL)[number];

function ausente(valor: string | undefined): boolean {
  return valor === undefined || valor.trim() === '' || /^<.*>$/s.test(valor.trim());
}

/**
 * Falha cedo (em `main.ts`) se a configuração de e-mail estiver incompleta ou insegura (spec 0004):
 * - `EMAIL_ADAPTADOR` obrigatório: `captura` (dev/testes; nada é enviado) ou `resend`;
 * - `captura` é recusado com `NODE_ENV=production` e exige `EMAIL_CAPTURA_DIR`;
 * - `resend` exige `RESEND_API_KEY` e `EMAIL_REMETENTE`;
 * - `WEB_ORIGEM` (base do link do e-mail) precisa ser uma ORIGEM http(s) válida, sem caminho (e
 *   https em produção).
 * As mensagens citam só o NOME das variáveis, nunca os valores.
 */
export function validarConfiguracaoEmail(env: NodeJS.ProcessEnv): void {
  const problemas: string[] = [];
  const producao = env['NODE_ENV'] === 'production';
  const adaptador = env['EMAIL_ADAPTADOR']?.trim();

  if (adaptador === undefined || adaptador === '') {
    problemas.push(`EMAIL_ADAPTADOR não definida (use ${ADAPTADORES_EMAIL.join(' ou ')})`);
  } else if (!(ADAPTADORES_EMAIL as readonly string[]).includes(adaptador)) {
    problemas.push(`EMAIL_ADAPTADOR inválida (use ${ADAPTADORES_EMAIL.join(' ou ')})`);
  } else if (adaptador === 'captura') {
    if (producao) problemas.push('EMAIL_ADAPTADOR=captura não é permitida em produção');
    if (ausente(env['EMAIL_CAPTURA_DIR'])) problemas.push('EMAIL_CAPTURA_DIR não definida');
  } else {
    if (ausente(env['RESEND_API_KEY'])) problemas.push('RESEND_API_KEY não definida');
    if (ausente(env['EMAIL_REMETENTE'])) problemas.push('EMAIL_REMETENTE não definida');
  }

  const origem = env['WEB_ORIGEM']?.trim();
  if (origem === undefined || origem === '') {
    problemas.push('WEB_ORIGEM não definida (base do link do e-mail)');
  } else {
    let url: URL | undefined;
    try {
      url = new URL(origem);
    } catch {
      url = undefined;
    }
    if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin !== origem) {
      problemas.push('WEB_ORIGEM deve ser uma origem http(s) sem caminho nem barra final');
    } else if (producao && url.protocol !== 'https:') {
      problemas.push('WEB_ORIGEM deve usar https em produção');
    }
  }

  if (problemas.length > 0) {
    throw new Error(
      `Configuração de e-mail inválida: ${problemas.join('; ')} (veja .env.example).`,
    );
  }
}
