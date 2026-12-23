import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { ResolvedorVinculo } from '../../../shared/autenticacao/resolvedor-vinculo.js';
import type { VerificadorAcesso } from '../../../shared/autenticacao/verificador-acesso.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { DadosDaConexao } from './conexoes.js';
import type { MotivoEncerramento } from './contrato.js';

/** O que a conexão alcança. Barbeiro sem profissional e cliente sem cadastro: só o que é de todos. */
export interface AcessoDaConexao {
  fuso: string;
  profissionalId?: string | undefined;
  clienteId?: string | undefined;
}

export class AcessoTempoReal {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly verificador: VerificadorAcesso,
    private readonly resolvedor: ResolvedorVinculo,
  ) {}

  ler(barbeariaId: string, contaId: string, papel: Papel): Promise<AcessoDaConexao> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => ({
      fuso: await this.fusos.executar(tx, barbeariaId),
      profissionalId:
        papel === 'barbeiro'
          ? await this.profissionais.idDaConta(tx, barbeariaId, contaId)
          : undefined,
      clienteId:
        papel === 'cliente' ? await this.clientes.idDaConta(tx, barbeariaId, contaId) : undefined,
    }));
  }

  /** Sessão, vínculo, papel e escopo, como numa requisição nova. */
  async revalidar(dados: DadosDaConexao): Promise<MotivoEncerramento | undefined> {
    const conta = await this.verificador.verificar(dados.token);
    if (!conta) return 'sessao_expirada';
    const vinculo = await this.resolvedor.resolver(conta.contaId, dados.barbeariaId);
    if (vinculo?.papel !== dados.papel) return 'acesso_alterado';
    const atual = await this.ler(dados.barbeariaId, dados.contaId, dados.papel);
    const mesmoEscopo =
      atual.profissionalId === dados.profissionalId && atual.clienteId === dados.clienteId;
    return mesmoEscopo ? undefined : 'acesso_alterado';
  }
}
