import type {
  DisponibilidadeDoProfissionalAlterada,
  PublicadorEventos,
} from '../../../../shared/eventos.js';

/** Datas locais inclusivas; `null`: qualquer data. */
export type PeriodoAfetado = { dataInicio: string; dataFim: string } | null;

/** Avisa a mudança de disponibilidade (spec 0013). Chame só depois do commit. */
export async function avisarDisponibilidade(
  publicador: PublicadorEventos,
  barbeariaId: string,
  profissionalId: string,
  periodos: PeriodoAfetado[],
): Promise<void> {
  for (const periodo of periodos) {
    await publicador.publicar<DisponibilidadeDoProfissionalAlterada>({
      nome: 'DisponibilidadeDoProfissionalAlterada',
      tenantId: barbeariaId,
      profissionalId,
      dataInicio: periodo?.dataInicio ?? null,
      dataFim: periodo?.dataFim ?? null,
    });
  }
}
