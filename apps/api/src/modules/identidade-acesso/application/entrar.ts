import { Relogio } from '../../../shared/relogio.js';
import { LimiteExcedidoError, LimiteRequisicoes } from '../../../shared/limite-requisicoes.js';
import { rotuloAgente } from '../domain/agente.js';
import { normalizarEmail } from '../../../shared/email.js';
import { SenhaAlteradaError } from '../domain/erros.js';
import { partesLimiteLogin, REGRA_LIMITE_LOGIN } from '../domain/limites.js';
import { RepositorioConta, RepositorioSessao } from '../domain/repositorios.js';
import { TAMANHO_MAXIMO_SENHA } from '../domain/senha.js';
import { abrirSessao, DURACAO_ACESSO_SEGUNDOS } from '../domain/sessao.js';
import { CredenciaisInvalidasError, DadosLoginInvalidosError } from './erros.js';
import { GeradorRefresh, HashSenha, TokenAcesso } from './portas.js';
import type { SessaoEmitida } from './sessao-emitida.js';

export interface EntradaLogin {
  email: string | undefined;
  senha: string | undefined;
  /** `User-Agent` bruto; só o rótulo grosso é guardado. */
  agente: string | undefined;
  /** IP da requisição (já resolvido pela apresentação, respeitando `trust proxy`); só entra no HMAC. */
  origem: string;
}

export class Entrar {
  constructor(
    private readonly contas: RepositorioConta,
    private readonly sessoes: RepositorioSessao,
    private readonly hash: HashSenha,
    private readonly tokens: TokenAcesso,
    private readonly refresh: GeradorRefresh,
    private readonly relogio: Relogio,
    private readonly limite: LimiteRequisicoes,
  ) {}

  async executar(entrada: EntradaLogin): Promise<SessaoEmitida> {
    const { email, senha } = entrada;
    const faltando = [
      ...(email === undefined || email === ''
        ? [{ campo: 'email', mensagem: 'Informe o e-mail.' }]
        : []),
      ...(senha === undefined || senha === ''
        ? [{ campo: 'senha', mensagem: 'Informe a senha.' }]
        : []),
    ];
    if (faltando.length > 0 || email === undefined || senha === undefined) {
      throw new DadosLoginInvalidosError(faltando);
    }

    // E-mail malformado se comporta como e-mail inexistente (mesma resposta e mesmo custo).
    const emailNormalizado = normalizarEmail(email);

    // R8: reserva atômica ANTES do Argon2 (e antes de saber se a conta existe: resposta idêntica).
    const partes = partesLimiteLogin(emailNormalizado, email, entrada.origem);
    const reserva = await this.limite.reservar(REGRA_LIMITE_LOGIN, partes, this.relogio.agora());
    if (!reserva.permitido) throw new LimiteExcedidoError(reserva.retentarEmSegundos ?? 1);

    const conta = emailNormalizado ? await this.contas.buscarPorEmail(emailNormalizado) : undefined;

    // EXATAMENTE uma verificação Argon2 nos dois caminhos (R5): hash fictício se não há conta.
    const senhaLonga = senha.length > TAMANHO_MAXIMO_SENHA;
    const hashAlvo = conta?.senhaHash ?? (await this.hash.hashFicticio());
    const confere = await this.hash.verificar(senhaLonga ? '' : senha, hashAlvo);
    if (!conta || !confere || senhaLonga) throw new CredenciaisInvalidasError();

    const agora = this.relogio.agora();
    const refresh = this.refresh.gerar();
    const nova = abrirSessao(conta.id, rotuloAgente(entrada.agente), agora);
    // A senha pode ter sido redefinida entre a verificação acima e a abertura da sessão: o repositório
    // confere o hash sob trava e, se mudou, recusamos com o mesmo 401 neutro (spec 0004).
    let sessaoId: string;
    try {
      ({ id: sessaoId } = await this.sessoes.abrir(nova, refresh.hash, agora, conta.senhaHash));
    } catch (erro) {
      if (erro instanceof SenhaAlteradaError) throw new CredenciaisInvalidasError();
      throw erro;
    }
    // Sucesso (sessão aberta) zera o contador do par e-mail+origem.
    await this.limite.zerar(REGRA_LIMITE_LOGIN, partes);
    const acesso = await this.tokens.emitir({ contaId: conta.id, sessaoId }, agora);
    return {
      tokenAcesso: acesso.token,
      acessoExpiraEm: acesso.expiraEm,
      acessoDuracaoSegundos: DURACAO_ACESSO_SEGUNDOS,
      refresh: refresh.token,
      refreshExpiraEm: nova.expiraEm,
    };
  }
}
