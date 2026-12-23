import { RepositorioConta } from '../domain/repositorios.js';

export interface ContaDaSessao {
  id: string;
  nome: string;
  email: string;
}

export class ObterConta {
  constructor(private readonly contas: RepositorioConta) {}

  async executar(contaId: string): Promise<ContaDaSessao | undefined> {
    const conta = await this.contas.buscarPorId(contaId);
    return conta && { id: conta.id, nome: conta.nome, email: conta.email };
  }
}
