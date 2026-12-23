import { Module } from '@nestjs/common';
import { ConsultarBarbeariaPorCodigo } from '../../nucleo/barbearia/application/consultar-barbearia-por-codigo.js';
import { BarbeariaModule } from '../../nucleo/barbearia/barbearia.module.js';
import { PublicadorEventos } from '../../shared/eventos.js';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import { LimiteRequisicoes } from '../../shared/limite-requisicoes.js';
import { Relogio } from '../../shared/relogio.js';
import { TrabalhoSegundoPlano } from '../../shared/trabalho-segundo-plano.js';
import { AlterarAcesso } from './application/alterar-acesso.js';
import { AutenticarAcesso } from './application/autenticar-acesso.js';
import { CadastrarConta } from './application/cadastrar-conta.js';
import { DesativarVinculoBarbeiro } from './application/desativar-vinculo-barbeiro.js';
import { GarantirVinculoBarbeiro } from './application/garantir-vinculo-barbeiro.js';
import { LocalizarContaPorEmail } from './application/localizar-conta-por-email.js';
import { ConsultarVinculosAtivos } from './application/consultar-vinculos-ativos.js';
import { EncerrarSessao } from './application/encerrar-sessao.js';
import { Entrar } from './application/entrar.js';
import { EntrarPorCodigo } from './application/entrar-por-codigo.js';
import { ConsultarNomeDaConta } from './application/consultar-nome-da-conta.js';
import { ListarAcessos } from './application/listar-acessos.js';
import { ListarAuditoriaAcesso } from './application/listar-auditoria-acesso.js';
import { ListarSessoes } from './application/listar-sessoes.js';
import { ObterConta } from './application/obter-conta.js';
import {
  EnviadorEmail,
  GeradorRefresh,
  GeradorTokenRedefinicao,
  HashSenha,
  LeituraNomeDaConta,
  TokenAcesso,
  VinculoDoBarbeiro,
} from './application/portas.js';
import { RedefinirSenha } from './application/redefinir-senha.js';
import { RenovarSessao } from './application/renovar-sessao.js';
import { ResolverVinculo } from './application/resolver-vinculo.js';
import { Sair } from './application/sair.js';
import { SolicitarRedefinicao } from './application/solicitar-redefinicao.js';
import {
  AlteracaoAcesso,
  CadastroVinculoCliente,
  LeituraAuditoriaAcesso,
  LeituraVinculosProprios,
  RepositorioConta,
  RepositorioRedefinicaoSenha,
  RepositorioSessao,
  RepositorioVinculo,
} from './domain/repositorios.js';
import { criarEnviadorEmail } from './infrastructure/enviador-email-configurado.js';
import { GeradorRefreshCripto } from './infrastructure/gerador-refresh-cripto.js';
import { GeradorTokenRedefinicaoCripto } from './infrastructure/gerador-token-redefinicao-cripto.js';
import { HashSenhaArgon2 } from './infrastructure/hash-senha-argon2.js';
import { LeituraAuditoriaAcessoPostgres } from './infrastructure/leitura-auditoria-acesso-postgres.js';
import { RepositorioContaPostgres } from './infrastructure/repositorio-conta-postgres.js';
import { RepositorioRedefinicaoSenhaPostgres } from './infrastructure/repositorio-redefinicao-senha-postgres.js';
import { RepositorioSessaoPostgres } from './infrastructure/repositorio-sessao-postgres.js';
import {
  AlteracaoAcessoPostgres,
  CadastroVinculoClientePostgres,
  LeituraNomeDaContaPostgres,
  LeituraVinculosPropriosPostgres,
  RepositorioVinculoPostgres,
  VinculoDoBarbeiroPostgres,
} from './infrastructure/repositorio-vinculo-postgres.js';
import { TokenAcessoJose } from './infrastructure/token-acesso-jose.js';
import { AcessosController } from './presentation/acessos.controller.js';
import { AutenticacaoController } from './presentation/autenticacao.controller.js';
import { RedefinicaoSenhaController } from './presentation/redefinicao-senha.controller.js';
import { VinculosController } from './presentation/vinculos.controller.js';
import {
  CONFIGURACAO_IDENTIDADE,
  type ConfiguracaoIdentidade,
} from './presentation/configuracao.js';

/** Raiz de composição do módulo `identidade-acesso` (ADR 0005 e 0006). */
@Module({
  imports: [BarbeariaModule],
  controllers: [
    AutenticacaoController,
    RedefinicaoSenhaController,
    AcessosController,
    VinculosController,
  ],
  providers: [
    {
      provide: CONFIGURACAO_IDENTIDADE,
      useFactory: (): ConfiguracaoIdentidade => ({ webOrigem: process.env['WEB_ORIGEM']?.trim() }),
    },
    {
      provide: HashSenha,
      // Aquece o hash fictício (mesmo custo) no boot, para o 1º login de e-mail inexistente não destoar.
      useFactory: async (): Promise<HashSenha> => {
        const hash = new HashSenhaArgon2();
        await hash.hashFicticio();
        return hash;
      },
    },
    { provide: GeradorRefresh, useClass: GeradorRefreshCripto },
    { provide: GeradorTokenRedefinicao, useClass: GeradorTokenRedefinicaoCripto },
    {
      provide: EnviadorEmail,
      // Adaptador por `EMAIL_ADAPTADOR` (validado em `main.ts`); sem configuração utilizável, só falha.
      useFactory: (): EnviadorEmail => criarEnviadorEmail(process.env),
    },
    {
      provide: TokenAcesso,
      // O segredo é validado em `main.ts`; sem ele, emitir e validar falham (nunca aceitam token).
      useFactory: (): TokenAcesso => new TokenAcessoJose(process.env['JWT_SEGREDO']),
    },
    {
      provide: RepositorioConta,
      useFactory: (executor: ExecutorTransacional): RepositorioConta =>
        new RepositorioContaPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: RepositorioSessao,
      useFactory: (executor: ExecutorTransacional): RepositorioSessao =>
        new RepositorioSessaoPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: RepositorioRedefinicaoSenha,
      useFactory: (executor: ExecutorTransacional): RepositorioRedefinicaoSenha =>
        new RepositorioRedefinicaoSenhaPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: CadastrarConta,
      useFactory: (
        contas: RepositorioConta,
        hash: HashSenha,
        relogio: Relogio,
        limite: LimiteRequisicoes,
      ): CadastrarConta => new CadastrarConta(contas, hash, relogio, limite),
      inject: [RepositorioConta, HashSenha, Relogio, LimiteRequisicoes],
    },
    {
      provide: Entrar,
      useFactory: (
        contas: RepositorioConta,
        sessoes: RepositorioSessao,
        hash: HashSenha,
        tokens: TokenAcesso,
        refresh: GeradorRefresh,
        relogio: Relogio,
        limite: LimiteRequisicoes,
      ): Entrar => new Entrar(contas, sessoes, hash, tokens, refresh, relogio, limite),
      inject: [
        RepositorioConta,
        RepositorioSessao,
        HashSenha,
        TokenAcesso,
        GeradorRefresh,
        Relogio,
        LimiteRequisicoes,
      ],
    },
    {
      provide: SolicitarRedefinicao,
      useFactory: (
        contas: RepositorioConta,
        redefinicoes: RepositorioRedefinicaoSenha,
        tokens: GeradorTokenRedefinicao,
        enviador: EnviadorEmail,
        relogio: Relogio,
        limite: LimiteRequisicoes,
        segundoPlano: TrabalhoSegundoPlano,
      ): SolicitarRedefinicao =>
        new SolicitarRedefinicao(
          contas,
          redefinicoes,
          tokens,
          enviador,
          relogio,
          limite,
          segundoPlano,
          process.env['WEB_ORIGEM']?.trim(),
        ),
      inject: [
        RepositorioConta,
        RepositorioRedefinicaoSenha,
        GeradorTokenRedefinicao,
        EnviadorEmail,
        Relogio,
        LimiteRequisicoes,
        TrabalhoSegundoPlano,
      ],
    },
    {
      provide: RedefinirSenha,
      useFactory: (
        redefinicoes: RepositorioRedefinicaoSenha,
        tokens: GeradorTokenRedefinicao,
        hash: HashSenha,
        relogio: Relogio,
        limite: LimiteRequisicoes,
      ): RedefinirSenha => new RedefinirSenha(redefinicoes, tokens, hash, relogio, limite),
      inject: [
        RepositorioRedefinicaoSenha,
        GeradorTokenRedefinicao,
        HashSenha,
        Relogio,
        LimiteRequisicoes,
      ],
    },
    {
      provide: Sair,
      useFactory: (sessoes: RepositorioSessao, refresh: GeradorRefresh, relogio: Relogio): Sair =>
        new Sair(sessoes, refresh, relogio),
      inject: [RepositorioSessao, GeradorRefresh, Relogio],
    },
    {
      provide: ListarSessoes,
      useFactory: (sessoes: RepositorioSessao, relogio: Relogio): ListarSessoes =>
        new ListarSessoes(sessoes, relogio),
      inject: [RepositorioSessao, Relogio],
    },
    {
      provide: EncerrarSessao,
      useFactory: (sessoes: RepositorioSessao, relogio: Relogio): EncerrarSessao =>
        new EncerrarSessao(sessoes, relogio),
      inject: [RepositorioSessao, Relogio],
    },
    {
      provide: RenovarSessao,
      useFactory: (
        sessoes: RepositorioSessao,
        tokens: TokenAcesso,
        refresh: GeradorRefresh,
        relogio: Relogio,
      ): RenovarSessao => new RenovarSessao(sessoes, tokens, refresh, relogio),
      inject: [RepositorioSessao, TokenAcesso, GeradorRefresh, Relogio],
    },
    {
      provide: ObterConta,
      useFactory: (contas: RepositorioConta): ObterConta => new ObterConta(contas),
      inject: [RepositorioConta],
    },
    {
      provide: VerificadorAcesso,
      useFactory: (
        tokens: TokenAcesso,
        sessoes: RepositorioSessao,
        relogio: Relogio,
      ): VerificadorAcesso => new AutenticarAcesso(tokens, sessoes, relogio),
      inject: [TokenAcesso, RepositorioSessao, Relogio],
    },
    {
      provide: RepositorioVinculo,
      useFactory: (executor: ExecutorTransacional): RepositorioVinculo =>
        new RepositorioVinculoPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: LeituraVinculosProprios,
      useFactory: (executor: ExecutorTransacional): LeituraVinculosProprios =>
        new LeituraVinculosPropriosPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: ConsultarVinculosAtivos,
      useFactory: (leitura: LeituraVinculosProprios): ConsultarVinculosAtivos =>
        new ConsultarVinculosAtivos(leitura),
      inject: [LeituraVinculosProprios],
    },
    {
      provide: CadastroVinculoCliente,
      useFactory: (executor: ExecutorTransacional): CadastroVinculoCliente =>
        new CadastroVinculoClientePostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: EntrarPorCodigo,
      useFactory: (
        barbearias: ConsultarBarbeariaPorCodigo,
        vinculos: CadastroVinculoCliente,
        limite: LimiteRequisicoes,
        eventos: PublicadorEventos,
        relogio: Relogio,
      ): EntrarPorCodigo => new EntrarPorCodigo(barbearias, vinculos, limite, eventos, relogio),
      inject: [
        ConsultarBarbeariaPorCodigo,
        CadastroVinculoCliente,
        LimiteRequisicoes,
        PublicadorEventos,
        Relogio,
      ],
    },
    {
      provide: AlteracaoAcesso,
      useFactory: (executor: ExecutorTransacional): AlteracaoAcesso =>
        new AlteracaoAcessoPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: AlterarAcesso,
      useFactory: (
        acessos: AlteracaoAcesso,
        eventos: PublicadorEventos,
        relogio: Relogio,
      ): AlterarAcesso => new AlterarAcesso(acessos, eventos, relogio),
      inject: [AlteracaoAcesso, PublicadorEventos, Relogio],
    },
    {
      provide: LeituraAuditoriaAcesso,
      useFactory: (executor: ExecutorTransacional): LeituraAuditoriaAcesso =>
        new LeituraAuditoriaAcessoPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: ListarAuditoriaAcesso,
      useFactory: (leitura: LeituraAuditoriaAcesso): ListarAuditoriaAcesso =>
        new ListarAuditoriaAcesso(leitura),
      inject: [LeituraAuditoriaAcesso],
    },
    { provide: VinculoDoBarbeiro, useClass: VinculoDoBarbeiroPostgres },
    {
      provide: GarantirVinculoBarbeiro,
      useFactory: (vinculos: VinculoDoBarbeiro, relogio: Relogio): GarantirVinculoBarbeiro =>
        new GarantirVinculoBarbeiro(vinculos, relogio),
      inject: [VinculoDoBarbeiro, Relogio],
    },
    {
      provide: DesativarVinculoBarbeiro,
      useFactory: (vinculos: VinculoDoBarbeiro, relogio: Relogio): DesativarVinculoBarbeiro =>
        new DesativarVinculoBarbeiro(vinculos, relogio),
      inject: [VinculoDoBarbeiro, Relogio],
    },
    {
      provide: LocalizarContaPorEmail,
      useFactory: (
        contas: RepositorioConta,
        limite: LimiteRequisicoes,
        relogio: Relogio,
      ): LocalizarContaPorEmail => new LocalizarContaPorEmail(contas, limite, relogio),
      inject: [RepositorioConta, LimiteRequisicoes, Relogio],
    },
    { provide: LeituraNomeDaConta, useFactory: () => new LeituraNomeDaContaPostgres() },
    {
      provide: ConsultarNomeDaConta,
      useFactory: (leitura: LeituraNomeDaConta): ConsultarNomeDaConta =>
        new ConsultarNomeDaConta(leitura),
      inject: [LeituraNomeDaConta],
    },
    {
      provide: ListarAcessos,
      useFactory: (vinculos: RepositorioVinculo): ListarAcessos => new ListarAcessos(vinculos),
      inject: [RepositorioVinculo],
    },
    {
      provide: ResolvedorVinculo,
      useFactory: (vinculos: RepositorioVinculo): ResolvedorVinculo =>
        new ResolverVinculo(vinculos),
      inject: [RepositorioVinculo],
    },
  ],
  exports: [
    VerificadorAcesso,
    ResolvedorVinculo,
    LocalizarContaPorEmail,
    GarantirVinculoBarbeiro,
    DesativarVinculoBarbeiro,
    ConsultarNomeDaConta,
  ],
})
export class IdentidadeAcessoModule {}
