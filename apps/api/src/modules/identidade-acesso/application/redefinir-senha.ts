import { LimiteRequisicoes } from '../../../shared/limite-requisicoes.js';
import { Relogio } from '../../../shared/relogio.js';
import { DadosRedefinicaoInvalidosError, TokenRedefinicaoInvalidoError } from '../domain/erros.js';
import { partesLimiteLogin, REGRA_LIMITE_LOGIN } from '../domain/limites.js';
import { RepositorioRedefinicaoSenha } from '../domain/repositorios.js';
import { validarPoliticaSenha } from '../domain/senha.js';
import { GeradorTokenRedefinicao, HashSenha } from './portas.js';

export interface EntradaRedefinicaoSenha {
  token: string | undefined;
  novaSenha: string | undefined;
  /** IP da requisição; usado só para zerar o limite de login do par e-mail + origem. */
  origem: string;
}

export class RedefinirSenha {
  constructor(
    private readonly redefinicoes: RepositorioRedefinicaoSenha,
    private readonly tokens: GeradorTokenRedefinicao,
    private readonly hash: HashSenha,
    private readonly relogio: Relogio,
    private readonly limite: LimiteRequisicoes,
  ) {}

  /**
   * Ordem (custo crescente): formato do token → validade (leitura barata) → política de senha →
   * Argon2 FORA da transação → confirmação atômica. Token inválido não custa Argon2; senha fora da
   * política não consome o token.
   */
  async executar(entrada: EntradaRedefinicaoSenha): Promise<void> {
    const { token, novaSenha } = entrada;
    if (token === undefined || !this.tokens.formatoValido(token)) {
      throw new TokenRedefinicaoInvalidoError();
    }
    const tokenHash = this.tokens.hashDe(token);
    if (!(await this.redefinicoes.tokenUtilizavel(tokenHash, this.relogio.agora()))) {
      throw new TokenRedefinicaoInvalidoError();
    }

    if (novaSenha === undefined || novaSenha === '') {
      throw new DadosRedefinicaoInvalidosError([
        { campo: 'senha', mensagem: 'Informe a nova senha.' },
      ]);
    }
    const problema = validarPoliticaSenha(novaSenha);
    if (problema !== undefined) {
      throw new DadosRedefinicaoInvalidosError([{ campo: 'senha', mensagem: problema }]);
    }

    const novaSenhaHash = await this.hash.gerar(novaSenha);
    const resultado = await this.redefinicoes.redefinir(
      tokenHash,
      novaSenhaHash,
      this.relogio.agora(),
    );
    // Recusa (corrida: outro uso, pedido mais novo ou expiração entre a leitura e a transação).
    if (resultado.tipo !== 'redefinida') throw new TokenRedefinicaoInvalidoError();

    try {
      // Quem acabou de provar a posse do e-mail e trocou a senha não fica preso a um bloqueio de login.
      await this.limite.zerar(
        REGRA_LIMITE_LOGIN,
        partesLimiteLogin(resultado.email, resultado.email, entrada.origem),
      );
    } catch {
      // A senha JÁ foi trocada e confirmada: falhar aqui devolveria erro a uma operação concluída.
      // O bloqueio de login expira sozinho (15 min); não há o que desfazer.
    }
  }
}
