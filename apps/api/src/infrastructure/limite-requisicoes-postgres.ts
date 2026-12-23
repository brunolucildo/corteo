import { createHmac } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { Global, Module } from '@nestjs/common';
import { ExecutorTransacional } from '../shared/executor-transacional.js';
import {
  LimiteRequisicoes,
  type RegraLimite,
  type ResultadoLimite,
} from '../shared/limite-requisicoes.js';
import { limiteTentativa } from './esquema/limite-tentativa.js';

const TAMANHO_MINIMO_SEGREDO = 32;

/** Chave do limite: HMAC-SHA256 (hex) de [escopo, ...partes]; JSON evita ambiguidade de concatenação. */
export function chaveDoLimite(
  segredo: string,
  regra: RegraLimite,
  partes: readonly string[],
): string {
  return createHmac('sha256', segredo)
    .update(JSON.stringify([regra.escopo, ...partes]))
    .digest('hex');
}

/**
 * Limite em tabela do PostgreSQL (sem Redis). A reserva é UM `INSERT ... ON CONFLICT DO UPDATE ...
 * RETURNING`: a linha fica travada durante o upsert, então requisições paralelas se serializam e o
 * contador nunca passa do esperado. Tabela global, acesso por `semBarbearia`.
 */
export class LimiteRequisicoesPostgres extends LimiteRequisicoes {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly segredo: string | undefined,
  ) {
    super();
  }

  private chave(regra: RegraLimite, partes: readonly string[]): string {
    if (
      this.segredo === undefined ||
      Buffer.byteLength(this.segredo, 'utf8') < TAMANHO_MINIMO_SEGREDO
    ) {
      throw new Error('limite_segredo_invalido');
    }
    return chaveDoLimite(this.segredo, regra, partes);
  }

  /** Conta uma tentativa e devolve o estado resultante (falhas e fim do bloqueio). */
  private incrementar(
    regra: RegraLimite,
    partes: readonly string[],
    agora: Date,
  ): Promise<{ falhas: number; bloqueadoAte: Date | null }> {
    const chave = this.chave(regra, partes);
    const instante = agora.toISOString();
    const corteJanela = new Date(agora.getTime() - regra.janelaMs).toISOString();
    const fimBloqueio = new Date(agora.getTime() + regra.bloqueioMs).toISOString();
    const t = limiteTentativa;
    // Janela vencida ou bloqueio expirado: o contador recomeça em 1 (esta tentativa).
    const recomeca = sql`((${t.bloqueadoAte} is not null and ${t.bloqueadoAte} <= ${instante}::timestamptz)
      or (${t.bloqueadoAte} is null and ${t.janelaInicio} <= ${corteJanela}::timestamptz))`;
    return this.executor.semBarbearia(async (tx) => {
      const [linha] = await tx
        .insert(limiteTentativa)
        .values({
          chave,
          escopo: regra.escopo,
          falhas: 1,
          janelaInicio: agora,
          bloqueadoAte: regra.maximo <= 1 ? new Date(fimBloqueio) : null,
        })
        .onConflictDoUpdate({
          target: t.chave,
          set: {
            falhas: sql`case when ${recomeca} then 1 else ${t.falhas} + 1 end`,
            janelaInicio: sql`case when ${recomeca} then ${instante}::timestamptz else ${t.janelaInicio} end`,
            bloqueadoAte: sql`case
              when ${recomeca} then (case when 1 >= ${regra.maximo}::int then ${fimBloqueio}::timestamptz else null end)
              when ${t.bloqueadoAte} is not null then ${t.bloqueadoAte}
              when ${t.falhas} + 1 >= ${regra.maximo}::int then ${fimBloqueio}::timestamptz
              else null end`,
          },
        })
        .returning({ falhas: t.falhas, bloqueadoAte: t.bloqueadoAte });
      if (!linha) throw new Error('limite_sem_retorno');
      return linha;
    });
  }

  async reservar(
    regra: RegraLimite,
    partes: readonly string[],
    agora: Date,
  ): Promise<ResultadoLimite> {
    const estado = await this.incrementar(regra, partes, agora);
    if (estado.falhas <= regra.maximo) return { permitido: true };
    return { permitido: false, retentarEmSegundos: segundosAte(estado.bloqueadoAte, agora) };
  }

  async consultar(
    regra: RegraLimite,
    partes: readonly string[],
    agora: Date,
  ): Promise<ResultadoLimite> {
    const chave = this.chave(regra, partes);
    const [linha] = await this.executor.semBarbearia((tx) =>
      tx
        .select({ bloqueadoAte: limiteTentativa.bloqueadoAte })
        .from(limiteTentativa)
        .where(eq(limiteTentativa.chave, chave))
        .limit(1),
    );
    const ate = linha?.bloqueadoAte;
    if (!ate || ate.getTime() <= agora.getTime()) return { permitido: true };
    return { permitido: false, retentarEmSegundos: segundosAte(ate, agora) };
  }

  async zerar(regra: RegraLimite, partes: readonly string[]): Promise<void> {
    const chave = this.chave(regra, partes);
    await this.executor.semBarbearia((tx) =>
      tx.delete(limiteTentativa).where(eq(limiteTentativa.chave, chave)),
    );
  }
}

/** Segundos até `ate`, arredondados para cima e nunca menores que 1. */
function segundosAte(ate: Date | null, agora: Date): number {
  if (!ate) return 1;
  return Math.max(1, Math.ceil((ate.getTime() - agora.getTime()) / 1000));
}

@Global()
@Module({
  providers: [
    {
      provide: LimiteRequisicoes,
      // O segredo é validado em `main.ts`; sem ele, qualquer uso falha (nunca deixa passar).
      useFactory: (executor: ExecutorTransacional): LimiteRequisicoes =>
        new LimiteRequisicoesPostgres(executor, process.env['LIMITE_SEGREDO']),
      inject: [ExecutorTransacional],
    },
  ],
  exports: [LimiteRequisicoes],
})
export class LimiteRequisicoesModule {}
