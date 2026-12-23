import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import type { Profissional } from '../domain/profissional.js';
import type { RepositorioProfissional } from './portas.js';

export interface ServicoExecutado {
  id: string;
  nome: string;
  ativo: boolean;
}

export interface ProfissionalVisto {
  id: string;
  nomeExibicao: string;
  ativo: boolean;
  servicos: ServicoExecutado[];
  /** Só para o administrador; nunca sai identificador nem e-mail da conta. */
  contaAssociada?: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

/** Quem não é administrador não recebe `contaAssociada` nem serviços inativos. */
export function verProfissional(
  profissional: Profissional,
  servicos: readonly ServicoExecutado[],
  papel: Papel,
): ProfissionalVisto {
  const { contaId, ...dados } = profissional;
  const administrador = papel === 'administrador';
  return {
    ...dados,
    servicos: servicos.filter((servico) => administrador || servico.ativo),
    ...(administrador ? { contaAssociada: contaId !== null } : {}),
  };
}

/** Junta os serviços executados (pelo contrato de `servicos`, sem JOIN) a cada profissional. */
export class VisaoDeProfissionais {
  constructor(
    private readonly profissionais: RepositorioProfissional,
    private readonly servicos: ServicosDaBarbearia,
  ) {}

  async montar(
    tx: TransacaoBanco,
    barbeariaId: string,
    lista: readonly Profissional[],
    papel: Papel,
  ): Promise<ProfissionalVisto[]> {
    const ids = await this.profissionais.servicoIdsDe(
      tx,
      barbeariaId,
      lista.map((profissional) => profissional.id),
    );
    const resumo = await this.servicos.resumir(tx, barbeariaId, [
      ...new Set([...ids.values()].flat()),
    ]);
    return lista.map((profissional) => {
      const meus = new Set(ids.get(profissional.id));
      return verProfissional(
        profissional,
        resumo.filter((servico) => meus.has(servico.id)),
        papel,
      );
    });
  }

  async servicoEstaAtivo(
    tx: TransacaoBanco,
    barbeariaId: string,
    servicoId: string,
  ): Promise<boolean> {
    const [servico] = await this.servicos.resumir(tx, barbeariaId, [servicoId]);
    return servico?.ativo === true;
  }

  async montarUm(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissional: Profissional,
    papel: Papel,
  ): Promise<ProfissionalVisto> {
    const [visto] = await this.montar(tx, barbeariaId, [profissional], papel);
    if (!visto) throw new Error('profissional_sem_visao');
    return visto;
  }
}
