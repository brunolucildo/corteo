import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { dataLocal } from '../../../shared/fuso.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { ProfissionaisDaBarbearia, ProfissionalResumido } from '../../profissionais/index.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { estaOcupado } from '../domain/disponibilidade/grade.js';
import {
  compararEdicao,
  conferirEditavel,
  exigencias,
  lerEdicao,
  type EntradaDeEdicao,
} from '../domain/edicao.js';
import { AgendamentoNaoEncontradoError, RegraVioladaError } from '../domain/erros.js';
import type { LeituraDaAgenda } from './agenda.js';
import { NO_PASSADO, noCampo } from './mensagens.js';
import type { RepositorioAgendamento } from './portas.js';
import { montarItens } from './remarcar-agendamento.js';

/**
 * Quem pode ficar com o agendamento (R8), com os valores atuais ou os pedidos, pelas mesmas regras do
 * `PATCH`. Só leitura, sem trava: a gravação confere tudo de novo.
 */
export class ConsultarProfissionaisDisponiveis {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly servicos: ServicosDaBarbearia,
    private readonly agenda: LeituraDaAgenda,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  async executar(
    barbeariaId: string,
    id: string,
    pedido: Pick<EntradaDeEdicao, 'inicio' | 'servicoIds'>,
  ): Promise<ProfissionalResumido[]> {
    const edicao = lerEdicao({ ...pedido, profissionalId: undefined, observacoes: undefined });
    if (!ehUuid(id)) throw new AgendamentoNaoEncontradoError();
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const atual = await this.agendamentos.buscar(tx, barbeariaId, id.toLowerCase());
      if (!atual) throw new AgendamentoNaoEncontradoError();
      const agora = this.relogio.agora();
      conferirEditavel(atual.status, atual.inicio, agora);
      const mudanca = compararEdicao(atual, edicao);
      const lidos = await this.servicos.lerParaConsulta(tx, barbeariaId, mudanca.novos);
      // Recusa serviço novo inativo. Só as durações importam: nome e preço não saem daqui.
      const { itens, fim } = montarItens(
        atual,
        mudanca,
        lidos.map((servico) => ({ ...servico, nome: '', precoCentavos: 0 })),
      );
      const { inicio, mudouHorario } = mudanca;
      if (mudouHorario && inicio <= agora) {
        throw new RegraVioladaError(...noCampo('inicio', NO_PASSADO));
      }

      const todos = itens.map((item) => item.servicoId);
      const outros = await this.profissionais.candidatos(tx, barbeariaId, todos);
      const ids = [...new Set([atual.profissionalId, ...outros])];
      const fuso = await this.fusos.executar(tx, barbeariaId);
      const data = dataLocal(inicio, fuso);
      const agendas = await this.agenda.ler(tx, barbeariaId, {
        fuso,
        profissionalIds: ids,
        de: data,
        ate: data,
        exceto: atual.id,
      });

      const livres: string[] = [];
      for (const profissionalId of ids) {
        const mudouProfissional = profissionalId !== atual.profissionalId;
        const exigido = exigencias({
          mudouProfissional,
          mudouHorario,
          fimAumentou: fim > atual.fim,
          novos: mudanca.novos,
          todos,
        });
        const regras = agendas.get(profissionalId)!.regras(data, []);
        if (estaOcupado(regras.ocupacoes, inicio, fim)) continue;
        if (exigido.jornada && !regras.cabe(inicio, fim)) continue;
        // Quem não é o atual já veio de `candidatos`: ativo e executa tudo.
        if (!mudouProfissional) {
          const situacao = await this.profissionais.consultar(tx, barbeariaId, profissionalId);
          if (exigido.profissionalAtivo && !situacao?.ativo) continue;
          const executa = await this.profissionais.executaTodos(
            tx,
            barbeariaId,
            profissionalId,
            exigido.executar,
          );
          if (!executa) continue;
        }
        livres.push(profissionalId);
      }
      const resumos = await this.profissionais.resumir(tx, barbeariaId, livres);
      return resumos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    });
  }
}
