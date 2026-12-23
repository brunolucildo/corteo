// Dublê em memória do limite de tentativas, só para testes unitários e `*.app.spec.ts` (sem Docker).
// A aritmética espelha o SQL de `LimiteRequisicoesPostgres`, que é verificado na integração.
import {
  LimiteRequisicoes,
  type RegraLimite,
  type ResultadoLimite,
} from '../src/shared/limite-requisicoes.js';

interface Estado {
  falhas: number;
  janelaInicio: number;
  bloqueadoAte: number | null;
}

export class LimiteMemoria extends LimiteRequisicoes {
  readonly estados = new Map<string, Estado>();

  private chave(regra: RegraLimite, partes: readonly string[]): string {
    return JSON.stringify([regra.escopo, ...partes]);
  }

  private incrementar(regra: RegraLimite, partes: readonly string[], agora: Date): Estado {
    const chave = this.chave(regra, partes);
    const t = agora.getTime();
    const atual = this.estados.get(chave);
    const recomeca =
      !atual ||
      (atual.bloqueadoAte !== null && atual.bloqueadoAte <= t) ||
      (atual.bloqueadoAte === null && atual.janelaInicio <= t - regra.janelaMs);
    const falhas = recomeca ? 1 : atual.falhas + 1;
    const bloqueadoAte = recomeca
      ? regra.maximo <= 1
        ? t + regra.bloqueioMs
        : null
      : (atual.bloqueadoAte ?? (falhas >= regra.maximo ? t + regra.bloqueioMs : null));
    const novo = { falhas, janelaInicio: recomeca ? t : atual.janelaInicio, bloqueadoAte };
    this.estados.set(chave, novo);
    return novo;
  }

  private bloqueio(estado: number | null, agora: Date): ResultadoLimite {
    const segundos = Math.max(1, Math.ceil(((estado ?? agora.getTime()) - agora.getTime()) / 1000));
    return { permitido: false, retentarEmSegundos: segundos };
  }

  reservar(regra: RegraLimite, partes: readonly string[], agora: Date): Promise<ResultadoLimite> {
    const estado = this.incrementar(regra, partes, agora);
    return Promise.resolve(
      estado.falhas <= regra.maximo
        ? { permitido: true }
        : this.bloqueio(estado.bloqueadoAte, agora),
    );
  }

  consultar(regra: RegraLimite, partes: readonly string[], agora: Date): Promise<ResultadoLimite> {
    const ate = this.estados.get(this.chave(regra, partes))?.bloqueadoAte ?? null;
    return Promise.resolve(
      ate !== null && ate > agora.getTime() ? this.bloqueio(ate, agora) : { permitido: true },
    );
  }

  zerar(regra: RegraLimite, partes: readonly string[]): Promise<void> {
    this.estados.delete(this.chave(regra, partes));
    return Promise.resolve();
  }
}
