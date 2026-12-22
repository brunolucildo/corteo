import { Relogio } from '../../../shared/relogio.js';
import { RepositorioSessao } from '../domain/repositorios.js';
import { SessaoNaoEncontradaError } from './erros.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Encerra uma sessão da PRÓPRIA conta; sessão alheia ou inexistente é `SessaoNaoEncontradaError` (404). */
export class EncerrarSessao {
  constructor(
    private readonly sessoes: RepositorioSessao,
    private readonly relogio: Relogio,
  ) {}

  async executar(contaId: string, sessaoId: string): Promise<void> {
    // Id que nem é UUID não vai ao banco (evita erro de tipo e trata como inexistente).
    if (!UUID.test(sessaoId)) throw new SessaoNaoEncontradaError();
    const resultado = await this.sessoes.encerrar(sessaoId, contaId, this.relogio.agora());
    if (resultado === 'inexistente') throw new SessaoNaoEncontradaError();
  }
}
