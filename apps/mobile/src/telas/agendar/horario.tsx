import type { EventoTempoReal } from '@corteo/cliente-api';
import { Redirect, useIsFocused, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { dataCurta, dataPorExtenso, diasDaJanela } from '../../agendamento/datas';
import { QUALQUER } from '../../agendamento/escolhas';
import { mensagemDaConsulta } from '../../agendamento/mensagens';
import { useAgendamento } from '../../agendamento/provedor-agendamento';
import { useHorarios } from '../../agendamento/usar-horarios';
import { IndicadorAoVivo } from '../../componentes/ao-vivo';
import { Botao } from '../../componentes/botao';
import { Opcao } from '../../componentes/opcao';
import { Tela } from '../../componentes/tela';
import { Alerta, Texto } from '../../componentes/texto';
import { useAoVivo } from '../../tempo-real/usar-ao-vivo';
import { BotaoVoltar, Recados } from './comum';

export function TelaHorario() {
  const roteador = useRouter();
  const { barbeariaId, escolhas, despachar } = useAgendamento();
  const { servicos, profissional, hoje, horario } = escolhas;
  const [recado, setRecado] = useState<string | null>(null);
  const [incompleto] = useState(() => servicos.length === 0 || !profissional);
  const focado = useIsFocused();
  const ativo = focado && !incompleto;
  const { carga, recarregar, reconsultarEmBreve } = useHorarios(ativo);

  const dia = escolhas.data ?? hoje;
  const profissionalId = profissional?.id;
  const aoEvento = useCallback(
    (evento: EventoTempoReal) => {
      // Não há retomada: ao (re)conectar, consulta de novo.
      if (evento.tipo === 'conexao.aberta') reconsultarEmBreve();
      if (evento.tipo !== 'disponibilidade.alterada' || dia === null) return;
      const { dataInicio, dataFim } = evento;
      const naData = dataInicio === null || (dataInicio <= dia && dia <= (dataFim ?? dataInicio));
      const doProfissional =
        profissionalId === QUALQUER || profissionalId === evento.profissionalId;
      // O evento não diz qual horário mudou: a lista vem de novo do servidor.
      if (naData && doProfissional) reconsultarEmBreve();
    },
    [dia, profissionalId, reconsultarEmBreve],
  );
  const aoVivo = useAoVivo(barbeariaId, { ativo, aoEvento });

  if (incompleto) return <Redirect href="/agendar" />;

  const dados = carga.tipo === 'pronto' ? carga.dados : null;
  const proximo = dados?.proximoDiaDisponivel ?? null;

  function continuar() {
    if (!horario) setRecado('Escolha o horário.');
    else {
      setRecado(null);
      roteador.push('/agendar/resumo');
    }
  }

  return (
    <Tela titulo="Escolha o dia e o horário" alinhamento="topo">
      <Recados />
      <IndicadorAoVivo estado={aoVivo} />
      {hoje !== null ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Dia"
          className="flex-row flex-wrap gap-2"
        >
          {diasDaJanela(hoje).map((opcao) => (
            <Opcao
              key={opcao}
              tipo="radio"
              rotulo={dataCurta(opcao)}
              rotuloAcessivel={dataPorExtenso(opcao)}
              marcado={dia === opcao}
              aoTocar={() => {
                setRecado(null);
                despachar({ tipo: 'data', data: opcao });
              }}
            />
          ))}
        </View>
      ) : null}
      {carga.tipo === 'carregando' ? <Texto>Carregando horários…</Texto> : null}
      {carga.tipo === 'erro' ? (
        <>
          <Alerta>{mensagemDaConsulta(carga.erro)}</Alerta>
          <Botao rotulo="Tentar novamente" aoTocar={recarregar} />
        </>
      ) : null}
      {carga.tipo === 'pronto' && carga.desatualizado ? (
        <>
          <Alerta>A lista pode estar desatualizada.</Alerta>
          <Botao rotulo="Atualizar" variante="secundario" aoTocar={recarregar} />
        </>
      ) : null}
      {dados ? (
        <>
          <Text className="text-sm text-suave dark:text-escuro-suave">
            {`Horários da barbearia (${dados.fuso})`}
          </Text>
          {dados.inicios.length === 0 ? (
            <>
              <Texto>{`Sem horários livres em ${dataPorExtenso(dados.data)}.`}</Texto>
              {proximo ? (
                <Botao
                  rotulo={`Ir para ${dataPorExtenso(proximo)}`}
                  variante="secundario"
                  aoTocar={() => despachar({ tipo: 'data', data: proximo })}
                />
              ) : null}
            </>
          ) : (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Horário"
              className="flex-row flex-wrap gap-2"
            >
              {dados.inicios.map(({ inicio, hora }) => (
                <Opcao
                  key={inicio}
                  tipo="radio"
                  rotulo={hora}
                  marcado={horario?.inicio === inicio}
                  aoTocar={() => {
                    setRecado(null);
                    despachar({
                      tipo: 'horario',
                      horario: { inicio, hora, data: dados.data, fuso: dados.fuso },
                    });
                  }}
                />
              ))}
            </View>
          )}
        </>
      ) : null}
      {recado ? <Alerta>{recado}</Alerta> : null}
      <Botao rotulo="Continuar" aoTocar={continuar} />
      <BotaoVoltar />
    </Tela>
  );
}
