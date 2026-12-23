import { Relogio } from '../../../shared/relogio.js';
import { LimiteExcedidoError, LimiteRequisicoes } from '../../../shared/limite-requisicoes.js';
import { validarCadastro, type EntradaCadastro } from '../domain/cadastro.js';
import { registrarConsentimentos } from '../domain/consentimento.js';
import { EmailJaCadastradoError } from '../domain/erros.js';
import { partesLimiteCadastro, REGRA_LIMITE_CADASTRO } from '../domain/limites.js';
import { RepositorioConta } from '../domain/repositorios.js';
import { HashSenha } from './portas.js';

export interface ContaCadastrada {
  id: string;
  nome: string;
  email: string;
}

export class CadastrarConta {
  constructor(
    private readonly contas: RepositorioConta,
    private readonly hash: HashSenha,
    private readonly relogio: Relogio,
    private readonly limite: LimiteRequisicoes,
  ) {}

  /**
   * Valida tudo, calcula o hash FORA da transação (Argon2 é lento) e grava conta + aceites de uma
   * vez. E-mail repetido sobe como `EmailJaCadastradoError` (409), decidido pela restrição única.
   */
  async executar(entrada: EntradaCadastro, origem: string): Promise<ContaCadastrada> {
    // R8: origem bloqueada por excesso de 409 recebe 429 antes de qualquer trabalho (leitura barata).
    const partes = partesLimiteCadastro(origem);
    const situacao = await this.limite.consultar(
      REGRA_LIMITE_CADASTRO,
      partes,
      this.relogio.agora(),
    );
    if (!situacao.permitido) throw new LimiteExcedidoError(situacao.retentarEmSegundos ?? 1);

    const dados = validarCadastro(entrada);
    const senhaHash = await this.hash.gerar(dados.senha);
    const agora = this.relogio.agora();
    let id: string;
    try {
      ({ id } = await this.contas.criarComConsentimentos(
        { nome: dados.nome, email: dados.email, senhaHash, criadaEm: agora },
        registrarConsentimentos(agora),
      ));
    } catch (erro) {
      // Só a resposta 409 conta para o limite (enumeração de e-mails pelo cadastro). A contagem é uma
      // reserva ATÔMICA feita depois do conflito: sob concorrência, o que passa do máximo vira 429
      // em vez de 409, então nenhuma origem recebe mais de `maximo` respostas 409 por janela.
      if (erro instanceof EmailJaCadastradoError) {
        const reserva = await this.limite.reservar(
          REGRA_LIMITE_CADASTRO,
          partes,
          this.relogio.agora(),
        );
        if (!reserva.permitido) throw new LimiteExcedidoError(reserva.retentarEmSegundos ?? 1);
      }
      throw erro;
    }
    return { id, nome: dados.nome, email: dados.email };
  }
}
export type { EntradaCadastro } from '../domain/cadastro.js';
