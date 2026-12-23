import { eq } from 'drizzle-orm';
import { conta } from '../../../infrastructure/esquema/conta.js';
import { consentimento } from '../../../infrastructure/esquema/consentimento.js';
import { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { NovoConsentimento } from '../domain/consentimento.js';
import { EmailJaCadastradoError } from '../domain/erros.js';
import { RepositorioConta, type ContaPersistida, type NovaConta } from '../domain/repositorios.js';
import { violaRestricaoUnica } from '../../../infrastructure/erro-postgres.js';

const COLUNAS = {
  id: conta.id,
  nome: conta.nome,
  email: conta.email,
  senhaHash: conta.senhaHash,
  criadaEm: conta.criadaEm,
};

/** Tabelas globais (sem RLS): acesso pelo executor `semBarbearia`, papel `corteo_app` (SELECT/INSERT). */
export class RepositorioContaPostgres extends RepositorioConta {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  async criarComConsentimentos(
    nova: NovaConta,
    consentimentos: readonly NovoConsentimento[],
  ): Promise<{ id: string }> {
    try {
      return await this.executor.semBarbearia(async (tx) => {
        const [linha] = await tx.insert(conta).values(nova).returning({ id: conta.id });
        if (!linha) throw new Error('insercao_sem_retorno');
        if (consentimentos.length > 0) {
          await tx.insert(consentimento).values(
            consentimentos.map((c) => ({
              contaId: linha.id,
              documento: c.documento,
              versao: c.versao,
              aceitoEm: c.aceitoEm,
            })),
          );
        }
        return { id: linha.id };
      });
    } catch (erro) {
      // Capturado FORA do executor: a transação já foi desfeita (ROLLBACK) quando chegamos aqui.
      if (violaRestricaoUnica(erro, 'conta_email_unique')) throw new EmailJaCadastradoError();
      throw erro;
    }
  }

  buscarPorEmail(emailNormalizado: string): Promise<ContaPersistida | undefined> {
    return this.executor.semBarbearia(async (tx) => {
      const [linha] = await tx
        .select(COLUNAS)
        .from(conta)
        .where(eq(conta.email, emailNormalizado))
        .limit(1);
      return linha;
    });
  }

  buscarPorId(id: string): Promise<ContaPersistida | undefined> {
    return this.executor.semBarbearia(async (tx) => {
      const [linha] = await tx.select(COLUNAS).from(conta).where(eq(conta.id, id)).limit(1);
      return linha;
    });
  }
}
