import { VerificadorAcesso } from '../../../shared/autenticacao/verificador-acesso.js';
import type { DadosContaAutenticada } from '../../../shared/autenticacao/conta-autenticada.js';
import { Relogio } from '../../../shared/relogio.js';
import { RepositorioSessao } from '../domain/repositorios.js';
import { sessaoAtiva } from '../domain/sessao.js';
import { TokenAcesso } from './portas.js';

/** Implementa a porta da guarda global: assinatura e prazo do JWT + sessão ainda ativa (leitura por PK). */
export class AutenticarAcesso extends VerificadorAcesso {
  constructor(
    private readonly tokens: TokenAcesso,
    private readonly sessoes: RepositorioSessao,
    private readonly relogio: Relogio,
  ) {
    super();
  }

  async verificar(tokenAcesso: string): Promise<DadosContaAutenticada | undefined> {
    const agora = this.relogio.agora();
    const dados = await this.tokens.validar(tokenAcesso, agora);
    if (!dados) return undefined;
    const sessao = await this.sessoes.buscarPorId(dados.sessaoId, dados.contaId);
    return sessao && sessaoAtiva(sessao, agora) ? dados : undefined;
  }
}
