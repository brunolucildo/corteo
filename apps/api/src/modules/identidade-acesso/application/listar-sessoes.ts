import { Relogio } from '../../../shared/relogio.js';
import { RepositorioSessao } from '../domain/repositorios.js';

export interface SessaoListada {
  id: string;
  /** Rótulo grosso do agente (ex.: "Chrome em Windows"); nunca o User-Agent bruto nem o IP. */
  agente: string;
  criadaEm: Date;
  /** A sessão do token de acesso que fez a consulta. */
  atual: boolean;
}

export class ListarSessoes {
  constructor(
    private readonly sessoes: RepositorioSessao,
    private readonly relogio: Relogio,
  ) {}

  async executar(contaId: string, sessaoAtualId: string): Promise<SessaoListada[]> {
    const ativas = await this.sessoes.listarAtivas(contaId, this.relogio.agora());
    return ativas.map((s) => ({
      id: s.id,
      agente: s.agente,
      criadaEm: s.criadaEm,
      atual: s.id === sessaoAtualId,
    }));
  }
}
