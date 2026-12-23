import { Relogio } from '../../../shared/relogio.js';
import { RepositorioSessao } from '../domain/repositorios.js';
import { GeradorRefresh } from './portas.js';

/**
 * Logout (R7): encerra a sessão a que o refresh pertence. Idempotente: refresh ausente, malformado,
 * desconhecido ou de sessão já encerrada não dá erro. Não exige token de acesso (que pode ter
 * expirado); a posse do refresh é a prova.
 */
export class Sair {
  constructor(
    private readonly sessoes: RepositorioSessao,
    private readonly refresh: GeradorRefresh,
    private readonly relogio: Relogio,
  ) {}

  async executar(refreshApresentado: string | undefined): Promise<void> {
    if (refreshApresentado === undefined || !this.refresh.formatoValido(refreshApresentado)) return;
    await this.sessoes.encerrarPorRefresh(
      this.refresh.hashDe(refreshApresentado),
      this.relogio.agora(),
    );
  }
}
