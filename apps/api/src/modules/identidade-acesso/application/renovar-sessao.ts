import { Relogio } from '../../../shared/relogio.js';
import { RepositorioSessao } from '../domain/repositorios.js';
import { DURACAO_ACESSO_SEGUNDOS } from '../domain/sessao.js';
import { RefreshInvalidoError } from './erros.js';
import { GeradorRefresh, TokenAcesso } from './portas.js';
import type { SessaoEmitida } from './sessao-emitida.js';

export class RenovarSessao {
  constructor(
    private readonly sessoes: RepositorioSessao,
    private readonly tokens: TokenAcesso,
    private readonly refresh: GeradorRefresh,
    private readonly relogio: Relogio,
  ) {}

  /**
   * Rotação do refresh (R6). Reuso encerra a sessão DENTRO da transação (o repositório confirma e
   * retorna `reuso`); só depois do COMMIT o 401 sai daqui, então o encerramento nunca se perde.
   */
  async executar(refreshApresentado: string | undefined): Promise<SessaoEmitida> {
    if (refreshApresentado === undefined || !this.refresh.formatoValido(refreshApresentado)) {
      throw new RefreshInvalidoError();
    }
    const agora = this.relogio.agora();
    const proximo = this.refresh.gerar();
    const resultado = await this.sessoes.rotacionar(
      this.refresh.hashDe(refreshApresentado),
      proximo.hash,
      agora,
    );
    if (resultado.tipo !== 'renovado') throw new RefreshInvalidoError();

    const acesso = await this.tokens.emitir(
      { contaId: resultado.contaId, sessaoId: resultado.sessaoId },
      agora,
    );
    return {
      tokenAcesso: acesso.token,
      acessoExpiraEm: acesso.expiraEm,
      acessoDuracaoSegundos: DURACAO_ACESSO_SEGUNDOS,
      refresh: proximo.token,
      refreshExpiraEm: resultado.expiraEm,
    };
  }
}
