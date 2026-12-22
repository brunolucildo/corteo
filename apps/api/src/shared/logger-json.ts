export type NivelLog = 'info' | 'warn' | 'error';
export type CamposLog = Record<string, string | number | boolean>;

/**
 * Logger JSON estruturado, uma linha por evento em stdout.
 * Aceita apenas campos escalares explícitos (nunca objetos de requisição),
 * para que dados pessoais não entrem por acidente.
 */
export class LoggerJson {
  registrar(nivel: NivelLog, mensagem: string, campos: CamposLog = {}): void {
    const linha = { timestamp: new Date().toISOString(), nivel, mensagem, ...campos };
    process.stdout.write(`${JSON.stringify(linha)}\n`);
  }

  info(mensagem: string, campos?: CamposLog): void {
    this.registrar('info', mensagem, campos);
  }

  warn(mensagem: string, campos?: CamposLog): void {
    this.registrar('warn', mensagem, campos);
  }

  error(mensagem: string, campos?: CamposLog): void {
    this.registrar('error', mensagem, campos);
  }
}
