import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { profissionalServico } from '../../../infrastructure/esquema/profissional-servico.js';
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
  type DiaDeHorarios,
  type ProfissionalResumido,
} from '../application/profissionais-da-barbearia.js';
import {
  calcularDisponibilidadeConfigurada,
  intervaloCabeNasJanelas,
} from '../domain/horarios/disponibilidade.js';
import { diaDaSemana, somarDias, unirContiguos } from '../domain/horarios/horario.js';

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

  async consultar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<{ ativo: boolean } | undefined> {
    const [linha] = await tx
      .select({ ativo: profissional.ativo })
      .from(profissional)
      .where(and(eq(profissional.tenantId, barbeariaId), eq(profissional.id, id)));
    return linha;
  }

  async candidatos(
    tx: TransacaoBanco,
    barbeariaId: string,
    servicoIds: string[],
  ): Promise<string[]> {
    if (servicoIds.length === 0) return [];
    const linhas = await tx
      .select({ id: profissional.id })
      .from(profissional)
      .innerJoin(
        profissionalServico,
        and(
          eq(profissionalServico.tenantId, profissional.tenantId),
          eq(profissionalServico.profissionalId, profissional.id),
        ),
      )
      .where(
        and(
          eq(profissional.tenantId, barbeariaId),
          eq(profissional.ativo, true),
          inArray(profissionalServico.servicoId, servicoIds),
        ),
      )
      .groupBy(profissional.id)
      .having(eq(count(), servicoIds.length))
      .orderBy(asc(profissional.criadoEm), asc(profissional.id));
    return linhas.map((linha) => linha.id);
  }

  async horariosDe(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
    de: string,
    ate: string,
  ): Promise<Map<string, Map<string, DiaDeHorarios>>> {
    if (ids.length === 0) return new Map();
    const fuso = await this.fusoDaBarbearia.executar(tx, barbeariaId);
    const jornadas = await this.jornadas.lerEmLote(tx, barbeariaId, ids);
    const excecoes = await this.excecoes.lerEmLote(tx, barbeariaId, ids, de, ate);
    const datas: string[] = [];
    for (let data = de; data <= ate; data = somarDias(data, 1)) datas.push(data);
    return new Map(
      ids.map((id) => {
        const regras = { ...jornadas.get(id)!, ...excecoes.get(id)! };
        const dias = datas.map((data): [string, DiaDeHorarios] => {
          const dia = diaDaSemana(data);
          return [
            data,
            {
              faixas: unirContiguos(regras.faixas.filter((f) => f.diaSemana === dia)),
              janelas: calcularDisponibilidadeConfigurada(regras, data, fuso),
            },
          ];
        });
        return [id, new Map(dias)];
      }),
    );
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
