import { LimiteExcedidoError, LimiteRequisicoes } from '../../../shared/limite-requisicoes.js';
import { Relogio } from '../../../shared/relogio.js';
import { TrabalhoSegundoPlano } from '../../../shared/trabalho-segundo-plano.js';
import { normalizarEmail } from '../../../shared/email.js';
import { DadosRedefinicaoInvalidosError } from '../domain/erros.js';
import {
  partesLimiteRedefinicaoConta,
  partesLimiteRedefinicaoOrigem,
  REGRA_LIMITE_REDEFINICAO_CONTA,
  REGRA_LIMITE_REDEFINICAO_ORIGEM,
} from '../domain/limites.js';
import {
  montarLinkRedefinicao,
  montarMensagemRedefinicao,
  novaRedefinicao,
} from '../domain/redefinicao-senha.js';
import { RepositorioConta, RepositorioRedefinicaoSenha } from '../domain/repositorios.js';
import { EnviadorEmail, GeradorTokenRedefinicao } from './portas.js';

export interface EntradaSolicitacaoRedefinicao {
  email: string | undefined;
  /** IP da requisição (já resolvido pela apresentação); só entra no HMAC do limite. */
  origem: string;
  correlationId: string;
}

export class SolicitarRedefinicao {
  constructor(
    private readonly contas: RepositorioConta,
    private readonly redefinicoes: RepositorioRedefinicaoSenha,
    private readonly tokens: GeradorTokenRedefinicao,
    private readonly enviador: EnviadorEmail,
    private readonly relogio: Relogio,
    private readonly limite: LimiteRequisicoes,
    private readonly segundoPlano: TrabalhoSegundoPlano,
    /** `WEB_ORIGEM`: a ÚNICA fonte da base do link (nunca `Host` nem `Origin` da requisição). */
    private readonly webOrigem: string | undefined,
  ) {}

  /**
   * Resposta neutra por construção (R1): aqui só se valida o formato, reservam-se os limites e se
   * agenda o trabalho. Busca da conta, token e envio rodam DEPOIS da resposta, então a latência e o
   * resultado não dependem de a conta existir.
   */
  async executar(entrada: EntradaSolicitacaoRedefinicao): Promise<void> {
    if (entrada.email === undefined || entrada.email.trim() === '') {
      throw new DadosRedefinicaoInvalidosError([{ campo: 'email', mensagem: 'Informe o e-mail.' }]);
    }
    const email = normalizarEmail(entrada.email);
    if (email === undefined) {
      throw new DadosRedefinicaoInvalidosError([
        { campo: 'email', mensagem: 'Informe um e-mail válido.' },
      ]);
    }

    // R5: origem primeiro, depois a conta; ambas ANTES de saber se a conta existe (429 idêntico).
    const origem = await this.limite.reservar(
      REGRA_LIMITE_REDEFINICAO_ORIGEM,
      partesLimiteRedefinicaoOrigem(entrada.origem),
      this.relogio.agora(),
    );
    if (!origem.permitido) throw new LimiteExcedidoError(origem.retentarEmSegundos ?? 1);
    const conta = await this.limite.reservar(
      REGRA_LIMITE_REDEFINICAO_CONTA,
      partesLimiteRedefinicaoConta(email),
      this.relogio.agora(),
    );
    if (!conta.permitido) throw new LimiteExcedidoError(conta.retentarEmSegundos ?? 1);

    this.segundoPlano.disparar('redefinicao_senha_enviar', entrada.correlationId, () =>
      this.processar(email),
    );
  }

  private async processar(email: string): Promise<void> {
    const conta = await this.contas.buscarPorEmail(email);
    if (!conta) return;
    const token = this.tokens.gerar();
    const agora = this.relogio.agora();
    await this.redefinicoes.emitir(novaRedefinicao(conta.id, token.hash, agora), agora);
    const mensagem = montarMensagemRedefinicao(montarLinkRedefinicao(this.webOrigem, token.token));
    await this.enviador.enviar({ para: conta.email, ...mensagem });
  }
}
