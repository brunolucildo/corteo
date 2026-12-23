import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { barbearia } from '../../../infrastructure/esquema/barbearia.js';
import { conta } from '../../../infrastructure/esquema/conta.js';
import { vinculo } from '../../../infrastructure/esquema/vinculo.js';
import { registrarAuditoria } from '../../../infrastructure/registro-auditoria.js';
import {
  CadastroAdministrador,
  type NovoAdministrador,
  type ResultadoNovoAdministrador,
} from '../domain/repositorios.js';

/**
 * Recebe a conexão ADMINISTRATIVA já aberta (só a CLI a cria). Ela ignora a RLS: `tenant_id` é sempre
 * explícito.
 */
export class RepositorioVinculoAdmin extends CadastroAdministrador {
  constructor(private readonly banco: NodePgDatabase) {
    super();
  }

  criar(novo: NovoAdministrador): Promise<ResultadoNovoAdministrador> {
    return this.banco.transaction(async (tx): Promise<ResultadoNovoAdministrador> => {
      const [alvoConta] = await tx
        .select({ id: conta.id })
        .from(conta)
        .where(eq(conta.email, novo.emailNormalizado))
        .limit(1);
      if (!alvoConta) return { tipo: 'conta_inexistente' };
      const [alvoBarbearia] = await tx
        .select({ id: barbearia.id })
        .from(barbearia)
        .where(and(eq(barbearia.codigoEntrada, novo.codigoEntrada), eq(barbearia.ativa, true)))
        .limit(1);
      if (!alvoBarbearia) return { tipo: 'barbearia_inexistente' };
      // Conta com vínculo (qualquer papel ou estado) não é alterada: a troca de papel é em "Acessos".
      const [criado] = await tx
        .insert(vinculo)
        .values({
          tenantId: alvoBarbearia.id,
          contaId: alvoConta.id,
          papel: 'administrador',
          ativo: true,
          criadoEm: novo.criadoEm,
          atualizadoEm: novo.criadoEm,
        })
        .onConflictDoNothing({ target: [vinculo.tenantId, vinculo.contaId] })
        .returning({ id: vinculo.id });
      if (!criado) return { tipo: 'ja_vinculada' };
      await registrarAuditoria(tx, {
        barbeariaId: alvoBarbearia.id,
        grupo: 'acesso',
        acao: 'vinculo.criado',
        ator: { tipo: 'cli' },
        alvo: { tipo: 'vinculo', id: criado.id },
        detalhes: { papelNovo: 'administrador' },
        ocorridaEm: novo.criadoEm,
      });
      return { tipo: 'criado', barbeariaId: alvoBarbearia.id };
    });
  }
}
