import type { TransacaoBanco } from '../shared/executor-transacional.js';
import { auditoria, type DetalhesAuditoria } from './esquema/auditoria.js';

export type AtorAuditoria = { tipo: 'conta'; contaId: string } | { tipo: 'cli' };

/** Cada grupo tem as suas ações e o seu tipo de alvo. */
type AssuntoAuditoria =
  | {
      grupo: 'acesso';
      acao: 'vinculo.criado' | 'vinculo.ativado' | 'vinculo.desativado' | 'vinculo.papel_alterado';
      alvo: { tipo: 'vinculo'; id: string };
    }
  | {
      grupo: 'profissionais';
      acao:
        | 'profissional.ativado'
        | 'profissional.desativado'
        | 'profissional.conta_associada'
        | 'profissional.conta_removida';
      alvo: { tipo: 'profissional'; id: string };
    }
  | {
      grupo: 'clientes';
      acao: 'cliente.criado' | 'cliente.alterado' | 'cliente.ativado' | 'cliente.desativado';
      alvo: { tipo: 'cliente'; id: string };
    }
  | {
      grupo: 'agendamentos';
      acao: 'agendamento.criado' | 'agendamento.cancelado' | 'agendamento.alterado';
      alvo: { tipo: 'agendamento'; id: string };
    };

export type RegistroAuditoria = AssuntoAuditoria & {
  barbeariaId: string;
  ator: AtorAuditoria;
  detalhes?: DetalhesAuditoria;
  ocorridaEm: Date;
};

/**
 * Grava a auditoria na MESMA transação da mudança (`tx`): se uma falhar, as duas são desfeitas. Novos
 * grupos e ações (Fases 2 e 3) entram nos tipos acima.
 */
export async function registrarAuditoria(
  tx: TransacaoBanco,
  registro: RegistroAuditoria,
): Promise<void> {
  await tx.insert(auditoria).values({
    tenantId: registro.barbeariaId,
    grupo: registro.grupo,
    acao: registro.acao,
    atorTipo: registro.ator.tipo,
    atorContaId: registro.ator.tipo === 'conta' ? registro.ator.contaId : null,
    alvoTipo: registro.alvo.tipo,
    alvoId: registro.alvo.id,
    detalhes: registro.detalhes ?? null,
    ocorridaEm: registro.ocorridaEm,
  });
}
