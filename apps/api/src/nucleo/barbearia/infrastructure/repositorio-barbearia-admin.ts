import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { barbearia } from '../../../infrastructure/esquema/barbearia.js';
import { CodigoEntradaDuplicadoError } from '../application/erros.js';
import { CadastroBarbearia } from '../application/portas.js';
import type { NovaBarbearia } from '../domain/barbearia.js';

/** SQLSTATE `unique_violation`. */
const VIOLACAO_DE_UNICIDADE = '23505';

/**
 * Recebe a conexão ADMINISTRATIVA já aberta (só a CLI a cria). O driver embrulha o erro do PostgreSQL
 * em `erro.cause`; a mensagem do Drizzle inclui o SQL e os parâmetros e nunca é repassada.
 */
export class RepositorioBarbeariaAdmin extends CadastroBarbearia {
  constructor(private readonly banco: NodePgDatabase) {
    super();
  }

  async criar(nova: NovaBarbearia): Promise<{ id: string }> {
    try {
      const [linha] = await this.banco
        .insert(barbearia)
        .values({
          nome: nova.nome,
          codigoEntrada: nova.codigoEntrada,
          fusoHorario: nova.fusoHorario,
          ativa: nova.ativa,
        })
        .returning({ id: barbearia.id });
      if (!linha) throw new Error('insercao_sem_retorno');
      return linha;
    } catch (erro) {
      const causa = (erro as { cause?: { code?: string } }).cause;
      if (causa?.code === VIOLACAO_DE_UNICIDADE) throw new CodigoEntradaDuplicadoError();
      throw erro;
    }
  }
}
