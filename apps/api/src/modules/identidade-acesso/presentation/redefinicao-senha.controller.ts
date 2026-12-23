import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Publica } from '../../../shared/autenticacao/index.js';
import { obterIdCorrelacao, type RequisicaoCorrelacionada } from '../../../shared/correlacao.js';
import {
  LimiteExcedidoError,
  LimiteExcedidoException,
} from '../../../shared/limite-requisicoes.js';
import { RequisicaoInvalidaException } from '../../../shared/requisicao-invalida.js';
import {
  DadosRedefinicaoInvalidosError,
  TokenRedefinicaoInvalidoError,
} from '../application/erros.js';
import { RedefinirSenha } from '../application/redefinir-senha.js';
import { SolicitarRedefinicao } from '../application/solicitar-redefinicao.js';
import {
  MENSAGEM_SOLICITACAO_REDEFINICAO,
  MENSAGEM_TOKEN_REDEFINICAO_INVALIDO,
} from '../application/mensagens-redefinicao.js';
import {
  ConfirmarRedefinicaoDto,
  SolicitacaoRedefinicaoRespostaDto,
  SolicitarRedefinicaoDto,
} from './autenticacao.dto.js';
import { objeto, texto } from '../../../shared/corpo-requisicao.js';
import { origemDe } from './requisicao.js';

/** Respostas desta rota nunca são cacheadas e a página do link não vaza o fragmento por `Referer`. */
function protegerResposta(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

@ApiTags('autenticacao')
@Controller('autenticacao/redefinicao-senha')
export class RedefinicaoSenhaController {
  constructor(
    private readonly solicitarRedefinicao: SolicitarRedefinicao,
    private readonly redefinirSenha: RedefinirSenha,
  ) {}

  @Publica()
  @Post()
  @HttpCode(202)
  @ApiOperation({
    operationId: 'solicitarRedefinicaoSenha',
    summary: 'Pede o link de redefinição de senha por e-mail (resposta sempre igual)',
  })
  @ApiAcceptedResponse({ type: SolicitacaoRedefinicaoRespostaDto })
  @ApiResponse({ status: 400, description: 'E-mail ausente ou malformado (`erros` por campo).' })
  @ApiResponse({
    status: 429,
    description: 'Limite de 3 pedidos por hora por e-mail e 10 por origem; veja `Retry-After`.',
  })
  @ApiResponse({ status: 503, description: 'Banco indisponível.' })
  async solicitar(
    @Body() corpo: SolicitarRedefinicaoDto,
    @Req() req: RequisicaoCorrelacionada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SolicitacaoRedefinicaoRespostaDto> {
    protegerResposta(res);
    await this.traduzir(() =>
      this.solicitarRedefinicao.executar({
        email: texto(objeto(corpo)['email']),
        origem: origemDe(req),
        correlationId: obterIdCorrelacao(req),
      }),
    );
    return { mensagem: MENSAGEM_SOLICITACAO_REDEFINICAO };
  }

  @Publica()
  @Post('confirmar')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'confirmarRedefinicaoSenha',
    summary: 'Define a nova senha com o token do link (uso único) e encerra todas as sessões',
  })
  @ApiNoContentResponse({
    description: 'Senha trocada; todas as sessões da conta foram encerradas.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Token inválido, expirado ou usado (`erros` com `campo: "token"`) ou senha fora da política (`campo: "senha"`).',
  })
  @ApiResponse({ status: 503, description: 'Banco indisponível.' })
  async confirmar(
    @Body() corpo: ConfirmarRedefinicaoDto,
    @Req() req: RequisicaoCorrelacionada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    protegerResposta(res);
    const dados = objeto(corpo);
    await this.traduzir(() =>
      this.redefinirSenha.executar({
        token: texto(dados['token']),
        novaSenha: texto(dados['senha']),
        origem: origemDe(req),
      }),
    );
  }

  private async traduzir<T>(trabalho: () => Promise<T>): Promise<T> {
    try {
      return await trabalho();
    } catch (erro) {
      if (erro instanceof DadosRedefinicaoInvalidosError) {
        throw new RequisicaoInvalidaException(erro.erros);
      }
      if (erro instanceof TokenRedefinicaoInvalidoError) {
        throw new RequisicaoInvalidaException([
          { campo: 'token', mensagem: MENSAGEM_TOKEN_REDEFINICAO_INVALIDO },
        ]);
      }
      if (erro instanceof LimiteExcedidoError) {
        throw new LimiteExcedidoException(erro.retentarEmSegundos);
      }
      throw erro;
    }
  }
}
