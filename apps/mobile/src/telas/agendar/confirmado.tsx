import type { AgendamentoDetalhado } from '@corteo/cliente-api';
import { useRouter } from 'expo-router';
import { dataPorExtenso } from '../../agendamento/datas';
import { formatarReais } from '../../agendamento/dinheiro';
import { totais } from '../../agendamento/escolhas';
import { useAgendamento } from '../../agendamento/provedor-agendamento';
import { Botao } from '../../componentes/botao';
import { Tela } from '../../componentes/tela';
import { Linha } from './linha';

const STATUS: Record<AgendamentoDetalhado['status'], string> = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  em_atendimento: 'Em atendimento',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
  cliente_ausente: 'Cliente ausente',
};

/** Mostra o que o servidor gravou, não o que foi pedido. */
export function TelaConfirmado() {
  const roteador = useRouter();
  const { escolhas } = useAgendamento();
  if (!escolhas.confirmado) return null;
  const { agendamento, data, hora, fuso } = escolhas.confirmado;
  const { precoCentavos, duracaoMinutos } = totais(agendamento.itens);

  return (
    <Tela titulo="Agendamento registrado" alinhamento="topo">
      <Linha rotulo="Status" valor={STATUS[agendamento.status]} />
      <Linha rotulo="Profissional" valor={agendamento.profissional.nome} />
      <Linha
        rotulo="Serviços"
        valor={agendamento.itens
          .map((i) => `${i.nome} · ${formatarReais(i.precoCentavos)}`)
          .join('\n')}
      />
      <Linha rotulo="Data" valor={dataPorExtenso(data)} />
      <Linha rotulo="Horário" valor={`${hora} (${fuso})`} />
      <Linha rotulo="Duração total" valor={`${duracaoMinutos} min`} />
      <Linha rotulo="Preço total" valor={formatarReais(precoCentavos)} />
      <Botao rotulo="Voltar ao início" aoTocar={() => roteador.dismissTo('/')} />
    </Tela>
  );
}
