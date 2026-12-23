import { randomUUID } from 'node:crypto';
import { LoggerJson } from '../../../shared/logger-json.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { Assinante, Envio, EventoTempoReal, MotivoEncerramento } from './contrato.js';
import { podeReceber } from './filtro.js';

export const MAXIMO_DE_CONEXOES_POR_CONTA = 5;
export const INTERVALO_BATIMENTO_MS = 25_000;
/** De quanto em quanto o temporizador chama `pulsar()`. */
export const PERIODO_DO_PULSO_MS = 5_000;

export interface DadosDaConexao extends Assinante {
  /** Fica só aqui, na memória, para revalidar. Nunca vai para log. */
  token: string;
  expiraEm: Date;
  fuso: string;
}

/** Por onde a conexão escreve. */
export interface SaidaDaConexao {
  enviar(evento: EventoTempoReal): void;
  /** Comentário que mantém a conexão viva e descobre o cliente que sumiu. */
  pulsar(): void;
  concluir(): void;
}

/** `undefined`: segue válida. */
export type Revalidar = (dados: DadosDaConexao) => Promise<MotivoEncerramento | undefined>;

interface Conexao {
  dados: DadosDaConexao;
  saida: SaidaDaConexao;
  pulsadaEm: number;
}

/**
 * Conexões abertas e a entrega a elas (spec 0013), em memória: vale para uma instância só. A entrega é
 * síncrona e sem banco, para não atrasar quem publicou.
 */
export class ConexoesTempoReal {
  /** A ordem de inserção é a idade: a primeira de uma conta é a mais antiga. */
  private readonly conexoes = new Set<Conexao>();
  private encerrando = false;

  constructor(
    private readonly relogio: Relogio,
    private readonly revalidar: Revalidar,
    private readonly novoId: () => string = randomUUID,
    private readonly logger: LoggerJson = new LoggerJson(),
  ) {}

  get total(): number {
    return this.conexoes.size;
  }

  /** Envia `conexao.aberta` e devolve a remoção, para quando o cliente for embora. */
  registrar(dados: DadosDaConexao, saida: SaidaDaConexao): () => void {
    const conexao = { dados, saida, pulsadaEm: this.relogio.agora().getTime() };
    if (this.encerrando) {
      this.encerrar(conexao, 'servidor');
      return () => undefined;
    }
    const daConta = [...this.conexoes].filter((c) => c.dados.contaId === dados.contaId);
    const excesso = daConta.length - MAXIMO_DE_CONEXOES_POR_CONTA + 1;
    for (const antiga of daConta.slice(0, Math.max(0, excesso))) this.encerrar(antiga, 'limite');
    this.conexoes.add(conexao);
    this.entregar(conexao, { ...this.base(), tipo: 'conexao.aberta' });
    return () => {
      this.conexoes.delete(conexao);
    };
  }

  /** `envios` é calculado uma vez por fuso, para todos receberem o mesmo `id`. */
  publicar(barbeariaId: string, envios: (fuso: string) => Envio[]): void {
    const porFuso = new Map<string, Envio[]>();
    for (const conexao of this.conexoes) {
      const { barbeariaId: daConexao, fuso } = conexao.dados;
      if (daConexao !== barbeariaId) continue;
      const lista = porFuso.get(fuso) ?? envios(fuso);
      porFuso.set(fuso, lista);
      for (const { destino, evento } of lista) {
        if (podeReceber(conexao.dados, destino)) this.entregar(conexao, evento);
      }
    }
  }

  /** Encerra as vencidas; a cada 25 s por conexão, manda o batimento e revalida o acesso. */
  async pulsar(): Promise<void> {
    const agora = this.relogio.agora().getTime();
    // Meio período de tolerância: o temporizador que atrasa uns milissegundos não pula uma volta.
    const desde = INTERVALO_BATIMENTO_MS - PERIODO_DO_PULSO_MS / 2;
    const aRevalidar: Conexao[] = [];
    for (const conexao of this.conexoes) {
      if (agora >= conexao.dados.expiraEm.getTime()) this.encerrar(conexao, 'sessao_expirada');
      else if (agora - conexao.pulsadaEm >= desde) {
        conexao.pulsadaEm = agora;
        this.escrever(conexao, () => conexao.saida.pulsar());
        aRevalidar.push(conexao);
      }
    }
    await Promise.all(
      aRevalidar.map(async (conexao) => {
        // Sem resposta (banco fora), a conexão não fica: falha fechada.
        const motivo = await this.revalidar(conexao.dados).catch(() => 'servidor' as const);
        if (motivo && this.conexoes.has(conexao)) this.encerrar(conexao, motivo);
      }),
    );
  }

  /** Desligamento: o servidor HTTP só fecha sem conexões em aberto. */
  encerrarTodas(): void {
    this.encerrando = true;
    for (const conexao of this.conexoes) this.encerrar(conexao, 'servidor');
  }

  private base(): { id: string; instante: string } {
    return { id: this.novoId(), instante: this.relogio.agora().toISOString() };
  }

  /** Nada é entregue depois do prazo do token. */
  private entregar(conexao: Conexao, evento: EventoTempoReal): void {
    if (!this.conexoes.has(conexao)) return;
    if (this.relogio.agora() >= conexao.dados.expiraEm) {
      this.encerrar(conexao, 'sessao_expirada');
      return;
    }
    this.escrever(conexao, () => conexao.saida.enviar(evento));
  }

  private encerrar(conexao: Conexao, motivo: MotivoEncerramento): void {
    this.conexoes.delete(conexao);
    this.escrever(conexao, () => {
      conexao.saida.enviar({ ...this.base(), tipo: 'conexao.encerrada', motivo });
      conexao.saida.concluir();
    });
  }

  /** A falha de uma conexão a remove e não afeta as outras. */
  private escrever(conexao: Conexao, acao: () => void): void {
    try {
      acao();
    } catch (erro) {
      this.conexoes.delete(conexao);
      this.logger.error('falha_envio_tempo_real', {
        tipoErro: erro instanceof Error ? erro.name : 'desconhecido',
      });
    }
  }
}
