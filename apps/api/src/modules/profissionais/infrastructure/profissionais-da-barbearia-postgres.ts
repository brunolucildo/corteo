import { and, eq, inArray } from 'drizzle-orm';
import { profissional } from '../../../infrastructure/esquema/profissional.js';
import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { dataLocal } from '../../../shared/fuso.js';
import { lerJanelas } from '../application/horarios/janelas.js';
import type { ExcecoesNoPeriodo } from '../application/horarios/portas-excecoes.js';
import type { RepositorioJornada } from '../application/horarios/portas.js';
import type { RepositorioProfissional } from '../application/portas.js';
import {
  ProfissionaisDaBarbearia,
  type ProfissionalResumido,
} from '../application/profissionais-da-barbearia.js';
import { intervaloCabeNasJanelas } from '../domain/horarios/disponibilidade.js';

export class ProfissionaisDaBarbeariaPostgres extends ProfissionaisDaBarbearia {
  constructor(
    private readonly profissionais: RepositorioProfissional,
    private readonly jornadas: RepositorioJornada,
    private readonly excecoes: ExcecoesNoPeriodo,
    private readonly fusoDaBarbearia: ConsultarFusoDaBarbearia,
  ) {
    super();
  }

  travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<{ ativo: boolean } | undefined> {
    return this.profissionais.travar(tx, barbeariaId, id);
  }

  async executaTodos(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    servicoIds: string[],
  ): Promise<boolean> {
    const porProfissional = await this.profissionais.servicoIdsDe(tx, barbeariaId, [id]);
    const executados = new Set(porProfissional.get(id));
    return servicoIds.every((servicoId) => executados.has(servicoId));
  }

  async estaDisponivel(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    inicio: Date,
    fim: Date,
  ): Promise<boolean> {
    const fuso = await this.fusoDaBarbearia.executar(tx, barbeariaId);
    const datas = [dataLocal(inicio, fuso)];
    const [dia] = await lerJanelas(tx, this.jornadas, this.excecoes, barbeariaId, id, datas, fuso);
    return intervaloCabeNasJanelas(dia!.janelas, inicio, fim);
  }

  async idDaConta(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
  ): Promise<string | undefined> {
    const [linha] = await tx
      .select({ id: profissional.id })
      .from(profissional)
      .where(and(eq(profissional.tenantId, barbeariaId), eq(profissional.contaId, contaId)));
    return linha?.id;
  }

  async resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ProfissionalResumido[]> {
    if (ids.length === 0) return [];
    return tx
      .select({ id: profissional.id, nome: profissional.nomeExibicao })
      .from(profissional)
      .where(and(eq(profissional.tenantId, barbeariaId), inArray(profissional.id, ids)));
  }
}
