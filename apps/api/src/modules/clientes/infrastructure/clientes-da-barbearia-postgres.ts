import { and, eq, inArray } from 'drizzle-orm';
import { cliente } from '../../../infrastructure/esquema/cliente.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import {
  ClientesDaBarbearia,
  type ClienteParaAgenda,
} from '../application/clientes-da-barbearia.js';

export class ClientesDaBarbeariaPostgres extends ClientesDaBarbearia {
  async travarAtivo(tx: TransacaoBanco, barbeariaId: string, id: string): Promise<boolean> {
    const linhas = await tx
      .select({ id: cliente.id })
      .from(cliente)
      .where(and(eq(cliente.tenantId, barbeariaId), eq(cliente.id, id), eq(cliente.ativo, true)))
      .for('share');
    return linhas.length > 0;
  }

  async estaAtivo(tx: TransacaoBanco, barbeariaId: string, id: string): Promise<boolean> {
    const linhas = await tx
      .select({ id: cliente.id })
      .from(cliente)
      .where(and(eq(cliente.tenantId, barbeariaId), eq(cliente.id, id), eq(cliente.ativo, true)));
    return linhas.length > 0;
  }

  async idDaConta(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
  ): Promise<string | undefined> {
    const [linha] = await tx
      .select({ id: cliente.id })
      .from(cliente)
      .where(and(eq(cliente.tenantId, barbeariaId), eq(cliente.contaId, contaId)));
    return linha?.id;
  }

  async resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ClienteParaAgenda[]> {
    if (ids.length === 0) return [];
    return tx
      .select({ id: cliente.id, nome: cliente.nome })
      .from(cliente)
      .where(and(eq(cliente.tenantId, barbeariaId), inArray(cliente.id, ids)));
  }
}
