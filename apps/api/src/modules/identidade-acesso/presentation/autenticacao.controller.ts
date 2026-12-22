import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  ContaAutenticada,
  Publica,
  type DadosContaAutenticada,
} from '../../../shared/autenticacao/index.js';
import {
  LimiteExcedidoError,
  LimiteExcedidoException,
} from '../../../shared/limite-requisicoes.js';
import {
  ConflitoDeCampoException,
  RequisicaoInvalidaException,
} from '../../../shared/requisicao-invalida.js';
import { CadastrarConta } from '../application/cadastrar-conta.js';
import { EncerrarSessao } from '../application/encerrar-sessao.js';
import { Entrar } from '../application/entrar.js';
import {
  CredenciaisInvalidasError,
  DadosCadastroInvalidosError,
  DadosLoginInvalidosError,
  EmailJaCadastradoError,
  RefreshInvalidoError,
  SessaoNaoEncontradaError,
} from '../application/erros.js';
import { ListarSessoes } from '../application/listar-sessoes.js';
import { ObterConta } from '../application/obter-conta.js';
import { RenovarSessao } from '../application/renovar-sessao.js';
import { Sair } from '../application/sair.js';
import type { SessaoEmitida } from '../application/sessao-emitida.js';
import {
  CadastroDto,
  ContaAtualDto,
  ContaCadastradaDto,
  LoginDto,
  RenovarDto,
  SairDto,
  SessaoRespostaDto,
  SessoesDto,
} from './autenticacao.dto.js';
import { CONFIGURACAO_IDENTIDADE, type ConfiguracaoIdentidade } from './configuracao.js';
import {
  CABECALHO_CSRF,
  lerCookie,
  NOME_COOKIE_REFRESH,
  opcoesCookieRefresh,
  opcoesLimpezaCookie,
  VALOR_CABECALHO_CSRF,
} from './cookie-refresh.js';

function objeto(corpo: unknown): Record<string, unknown> {
  return typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo)
    ? (corpo as Record<string, unknown>)
    : {};
}

function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' ? valor : undefined;
}

function cabecalho(req: Request, nome: string): string | undefined {
  const valor = req.headers[nome];
  return typeof valor === 'string' ? valor : undefined;
}

/** IP da requisição (respeita `trust proxy`); `::ffff:` do IPv4 mapeado é removido para unificar a chave. */
function origemDe(req: Request): string {
  return (req.ip ?? '').replace(/^::ffff:/i, '');
}

@ApiTags('autenticacao')
@Controller('autenticacao')
export class AutenticacaoController {
  constructor(
    private readonly cadastrarConta: CadastrarConta,
    private readonly entrar: Entrar,
    private readonly renovarSessao: RenovarSessao,
    private readonly obterConta: ObterConta,
    private readonly sair: Sair,
    private readonly listarSessoes: ListarSessoes,
    private readonly encerrarSessao: EncerrarSessao,
    @Inject(CONFIGURACAO_IDENTIDADE) private readonly configuracao: ConfiguracaoIdentidade,
  ) {}

  @Publica()
  @Post('cadastro')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'cadastrarConta',
    summary: 'Cadastra uma conta com aceite versionado',
  })
  @ApiCreatedResponse({ type: ContaCadastradaDto })
  @ApiResponse({ status: 400, description: 'Dados inválidos (`erros` por campo).' })
  @ApiResponse({ status: 409, description: 'E-mail já cadastrado.' })
  @ApiResponse({
    status: 429,
    description: 'Origem bloqueada por excessos de 409 (5 em 15 min); veja `Retry-After`.',
  })
  async cadastrar(@Body() corpo: CadastroDto, @Req() req: Request): Promise<ContaCadastradaDto> {
    const dados = objeto(corpo);
    return this.traduzir(() =>
      this.cadastrarConta.executar(
        {
          nome: texto(dados['nome']),
          email: texto(dados['email']),
          senha: texto(dados['senha']),
          termosVersao: texto(dados['termosVersao']),
          privacidadeVersao: texto(dados['privacidadeVersao']),
        },
        origemDe(req),
      ),
    );
  }

  @Publica()
  @Post('entrar')
  @HttpCode(200)
  @ApiOperation({ operationId: 'entrar', summary: 'Login com e-mail e senha' })
  @ApiOkResponse({ type: SessaoRespostaDto })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas (mensagem única).' })
  @ApiResponse({
    status: 429,
    description: 'Limite de 5 falhas em 15 min por e-mail e origem; veja `Retry-After`.',
  })
  @ApiResponse({ status: 403, description: 'Modo cookie sem `Origin` da web e cabeçalho próprio.' })
  async fazerLogin(
    @Body() corpo: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessaoRespostaDto> {
    const dados = objeto(corpo);
    const modoCorpo = dados['modo'] === 'corpo';
    if (!modoCorpo) this.exigirOrigemWeb(req);
    const sessao = await this.traduzir(() =>
      this.entrar.executar({
        email: texto(dados['email']),
        senha: texto(dados['senha']),
        agente: cabecalho(req, 'user-agent'),
        origem: origemDe(req),
      }),
    );
    return this.responder(res, sessao, modoCorpo);
  }

  @Publica()
  @Post('renovar')
  @HttpCode(200)
  @ApiOperation({ operationId: 'renovarSessao', summary: 'Gira o refresh e emite novo acesso' })
  @ApiOkResponse({ type: SessaoRespostaDto })
  @ApiResponse({ status: 401, description: 'Refresh inválido, expirado ou reutilizado.' })
  @ApiResponse({ status: 403, description: 'Modo cookie sem `Origin` da web e cabeçalho próprio.' })
  async renovar(
    @Body() corpo: RenovarDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessaoRespostaDto> {
    const noCorpo = texto(objeto(corpo)['tokenRenovacao']);
    const modoCorpo = noCorpo !== undefined;
    let refresh = noCorpo;
    if (!modoCorpo) {
      this.exigirOrigemWeb(req);
      refresh = lerCookie(cabecalho(req, 'cookie'), NOME_COOKIE_REFRESH);
    }
    try {
      const sessao = await this.traduzir(() => this.renovarSessao.executar(refresh));
      return this.responder(res, sessao, modoCorpo);
    } catch (erro) {
      // Refresh recusado no modo web: o cookie não serve mais, então o navegador o descarta.
      if (!modoCorpo && erro instanceof UnauthorizedException) {
        res.clearCookie(NOME_COOKIE_REFRESH, opcoesLimpezaCookie);
        res.setHeader('Cache-Control', 'no-store');
      }
      throw erro;
    }
  }

  @Publica()
  @Post('sair')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'sair',
    summary: 'Encerra a sessão do refresh apresentado (idempotente; não exige acesso válido)',
  })
  @ApiNoContentResponse({ description: 'Sessão encerrada (ou já inexistente/encerrada).' })
  @ApiResponse({ status: 403, description: 'Modo cookie sem `Origin` da web e cabeçalho próprio.' })
  async sairDaSessao(
    @Body() corpo: SairDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const noCorpo = texto(objeto(corpo)['tokenRenovacao']);
    const modoCorpo = noCorpo !== undefined;
    let refresh = noCorpo;
    if (!modoCorpo) {
      this.exigirOrigemWeb(req);
      refresh = lerCookie(cabecalho(req, 'cookie'), NOME_COOKIE_REFRESH);
    }
    res.setHeader('Cache-Control', 'no-store');
    await this.sair.executar(refresh);
    // O cookie só é limpo DEPOIS do sucesso: se o encerramento falhar (ex.: 503), a sessão segue
    // viva no servidor e o navegador não pode fingir que saiu.
    if (!modoCorpo) res.clearCookie(NOME_COOKIE_REFRESH, opcoesLimpezaCookie);
  }

  @Get('sessoes')
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'listarSessoes', summary: 'Sessões ativas da própria conta' })
  @ApiOkResponse({ type: SessoesDto })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  async sessoes(
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessoesDto> {
    res.setHeader('Cache-Control', 'no-store');
    const lista = await this.listarSessoes.executar(autenticada.contaId, autenticada.sessaoId);
    return {
      itens: lista.map((s) => ({
        id: s.id,
        agente: s.agente,
        criadaEm: s.criadaEm.toISOString(),
        atual: s.atual,
      })),
    };
  }

  @Delete('sessoes/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'encerrarSessao', summary: 'Encerra uma sessão da própria conta' })
  @ApiNoContentResponse({ description: 'Sessão encerrada; o acesso dela deixa de valer na hora.' })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  @ApiResponse({ status: 404, description: 'Sessão inexistente ou de outra conta.' })
  async encerrar(
    @Param('id') id: string,
    @ContaAutenticada() autenticada: DadosContaAutenticada,
  ): Promise<void> {
    await this.traduzir(() => this.encerrarSessao.executar(autenticada.contaId, id));
  }

  @Get('conta')
  @ApiBearerAuth()
  @ApiOperation({ operationId: 'obterContaAtual', summary: 'Dados da conta autenticada' })
  @ApiOkResponse({ type: ContaAtualDto })
  @ApiResponse({ status: 401, description: 'Sem token de acesso válido.' })
  async conta(
    @ContaAutenticada() autenticada: DadosContaAutenticada,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ContaAtualDto> {
    res.setHeader('Cache-Control', 'no-store');
    const conta = await this.obterConta.executar(autenticada.contaId);
    if (!conta) throw new NotFoundException('Conta não encontrada.');
    return conta;
  }

  /** Modo cookie: `Origin` exato da web e cabeçalho próprio (barreira de CSRF além do SameSite). */
  private exigirOrigemWeb(req: Request): void {
    const origemPermitida = this.configuracao.webOrigem;
    const ok =
      origemPermitida !== undefined &&
      cabecalho(req, 'origin') === origemPermitida &&
      cabecalho(req, CABECALHO_CSRF) === VALOR_CABECALHO_CSRF;
    if (!ok) throw new ForbiddenException('Origem da requisição não permitida.');
  }

  private responder(res: Response, sessao: SessaoEmitida, modoCorpo: boolean): SessaoRespostaDto {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const resposta: SessaoRespostaDto = {
      tokenAcesso: sessao.tokenAcesso,
      tipoToken: 'Bearer',
      expiraEm: sessao.acessoExpiraEm.toISOString(),
      expiraEmSegundos: sessao.acessoDuracaoSegundos,
    };
    if (modoCorpo) return { ...resposta, tokenRenovacao: sessao.refresh };
    res.cookie(NOME_COOKIE_REFRESH, sessao.refresh, opcoesCookieRefresh(sessao.refreshExpiraEm));
    return resposta;
  }

  private async traduzir<T>(trabalho: () => Promise<T>): Promise<T> {
    try {
      return await trabalho();
    } catch (erro) {
      if (erro instanceof DadosCadastroInvalidosError || erro instanceof DadosLoginInvalidosError) {
        throw new RequisicaoInvalidaException(erro.erros);
      }
      if (erro instanceof EmailJaCadastradoError) {
        throw new ConflitoDeCampoException('E-mail já cadastrado.', [
          { campo: 'email', mensagem: 'E-mail já cadastrado.' },
        ]);
      }
      if (erro instanceof CredenciaisInvalidasError) {
        throw new UnauthorizedException('Credenciais inválidas.');
      }
      if (erro instanceof SessaoNaoEncontradaError) {
        throw new NotFoundException('Sessão não encontrada.');
      }
      if (erro instanceof LimiteExcedidoError) {
        throw new LimiteExcedidoException(erro.retentarEmSegundos);
      }
      if (erro instanceof RefreshInvalidoError) {
        throw new UnauthorizedException('Sessão inválida ou expirada.');
      }
      throw erro;
    }
  }
}
