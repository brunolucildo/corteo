import { Redirect, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { dataPorExtenso, noFuso } from '../../agendamento/datas';
import { formatarReais } from '../../agendamento/dinheiro';
import {
  contarCaracteres,
  MAXIMO_OBSERVACOES,
  totais,
  type Horario,
} from '../../agendamento/escolhas';
import {
  ENVIO_ANTERIOR_INCERTO,
  ENVIO_INCERTO,
  OBSERVACOES_LONGAS,
  recusaDaCriacao,
  type Destino,
} from '../../agendamento/mensagens';
import { useAgendamento } from '../../agendamento/provedor-agendamento';
import { Botao } from '../../componentes/botao';
import { Campo } from '../../componentes/campo';
import { Tela } from '../../componentes/tela';
import { Alerta } from '../../componentes/texto';
import { mensagemDeErro } from '../../sessao/mensagens';
import { useSessao } from '../../sessao/provedor-sessao';
import { BotaoVoltar, Recados } from './comum';
import { Linha } from './linha';

const ROTA: Record<Exclude<Destino, 'resumo'>, Href> = {
  servicos: '/agendar',
  profissional: '/agendar/profissional',
  horario: '/agendar/horario',
};

export function TelaResumo() {
  const roteador = useRouter();
  const { cliente } = useSessao();
  const { barbeariaId, escolhas, despachar, chaveDe, enviando, enviarUmaVez, tratarProibido } =
    useAgendamento();
  const { servicos, profissional, horario, observacoes, incertos, aviso } = escolhas;
  const [incompleto] = useState(() => !profissional || !horario || servicos.length === 0);
  const [erro, setErro] = useState<string | null>(null);
  const [erroObservacoes, setErroObservacoes] = useState<string | undefined>(undefined);
  // A resposta pode chegar depois de a pessoa ter voltado: aí não se navega por ela.
  const montada = useRef(true);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);

  if (incompleto) return <Redirect href="/agendar" />;
  if (!profissional || !horario) {
    return (
      <Tela titulo="Confira o agendamento">
        <Recados />
        <BotaoVoltar />
      </Tela>
    );
  }

  const texto = observacoes.normalize('NFC').trim();
  const corpo = {
    profissionalId: profissional.id,
    servicoIds: servicos.map((s) => s.id),
    inicio: horario.inicio,
    ...(texto === '' ? {} : { observacoes: texto }),
  };
  // Como a API compara o pedido: a ordem dos serviços não conta.
  const conteudo = JSON.stringify({ ...corpo, servicoIds: [...corpo.servicoIds].sort() });
  const { precoCentavos, duracaoMinutos } = totais(servicos);
  const caracteres = contarCaracteres(observacoes);

  async function enviar(escolhido: Horario) {
    setErro(null);
    setErroObservacoes(undefined);
    if (caracteres > MAXIMO_OBSERVACOES) {
      setErroObservacoes(OBSERVACOES_LONGAS);
      return;
    }
    const resultado = await cliente.criarAgendamento(barbeariaId, corpo, chaveDe(conteudo));
    if (resultado.ok) {
      const agendamento = resultado.dados;
      // Numa repetição, o agendamento vem no estado atual e pode ter mudado de horário.
      const mesmo = Date.parse(agendamento.inicio) === Date.parse(escolhido.inicio);
      const quando = mesmo ? escolhido : noFuso(agendamento.inicio, escolhido.fuso);
      despachar({
        tipo: 'confirmado',
        confirmado: { agendamento, data: quando.data, hora: quando.hora, fuso: escolhido.fuso },
      });
      return;
    }
    const falha = resultado.erro;
    if (falha.tipo === 'nao_autenticado') return;
    // Sem resposta, o servidor pode ter gravado: a chave fica para a repetição.
    if (falha.tipo === 'indisponivel') {
      despachar({ tipo: 'incerto', conteudo, duvida: true });
      return;
    }
    // Resposta definitiva sobre o mesmo conteúdo: não há mais dúvida sobre ele.
    despachar({ tipo: 'incerto', conteudo, duvida: false });
    if (tratarProibido(falha)) return;
    const recusa = recusaDaCriacao(falha);
    if (!montada.current) {
      // A pessoa já saiu do resumo: o recado vai para onde ela estiver.
      despachar({
        tipo: 'recusa_tardia',
        aviso: recusa?.mensagem ?? mensagemDeErro(falha),
        inicio: recusa?.destino === 'horario' ? escolhido.inicio : null,
      });
    } else if (!recusa) {
      setErro(mensagemDeErro(falha));
    } else if (recusa.destino === 'resumo') {
      setErro(recusa.mensagem);
    } else {
      // Mantém as escolhas e leva ao passo que resolve; o horário é escolhido de novo.
      roteador.dismissTo(ROTA[recusa.destino]);
      despachar({ tipo: 'horario', horario: null });
      despachar({ tipo: 'aviso', aviso: recusa.mensagem });
    }
  }

  return (
    <Tela titulo="Confira o agendamento" alinhamento="topo">
      <Linha
        rotulo="Serviços"
        valor={servicos.map((s) => `${s.nome} · ${formatarReais(s.precoCentavos)}`).join('\n')}
      />
      <Linha rotulo="Profissional" valor={profissional.nome} />
      <Linha rotulo="Data" valor={dataPorExtenso(horario.data)} />
      <Linha rotulo="Horário" valor={`${horario.hora} (${horario.fuso})`} />
      <Linha rotulo="Duração total" valor={`${duracaoMinutos} min`} />
      <Linha rotulo="Preço total" valor={formatarReais(precoCentavos)} />
      <Campo
        rotulo="Observações (opcional)"
        value={observacoes}
        onChangeText={(novo) => despachar({ tipo: 'observacoes', texto: novo })}
        erro={erroObservacoes}
        multiline
        autoCapitalize="sentences"
        autoCorrect
        editable={!enviando}
      />
      <Text className="text-sm text-suave dark:text-escuro-suave">
        {`${caracteres}/${MAXIMO_OBSERVACOES} · Não informe dados de saúde.`}
      </Text>
      {aviso ? <Alerta>{aviso}</Alerta> : null}
      {incertos.length > 0 ? (
        <Alerta>{incertos.includes(conteudo) ? ENVIO_INCERTO : ENVIO_ANTERIOR_INCERTO}</Alerta>
      ) : null}
      {erro ? <Alerta>{erro}</Alerta> : null}
      <Botao
        rotulo="Confirmar agendamento"
        ocupado={enviando}
        aoTocar={() => void enviarUmaVez(() => enviar(horario))}
      />
      <BotaoVoltar />
    </Tela>
  );
}
