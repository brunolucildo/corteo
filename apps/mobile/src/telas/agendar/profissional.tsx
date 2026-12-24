import type { Profissional } from '@corteo/cliente-api';
import { Redirect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { buscarTodas, TAMANHO_DA_PAGINA } from '../../agendamento/buscar-todas';
import { QUALQUER, queExecutam } from '../../agendamento/escolhas';
import { mensagemDaConsulta } from '../../agendamento/mensagens';
import { useAgendamento } from '../../agendamento/provedor-agendamento';
import { useLista } from '../../agendamento/usar-lista';
import { Botao } from '../../componentes/botao';
import { Opcao } from '../../componentes/opcao';
import { Tela } from '../../componentes/tela';
import { Alerta, Texto } from '../../componentes/texto';
import { useSessao } from '../../sessao/provedor-sessao';
import { BotaoVoltar, Recados } from './comum';

const NOME_QUALQUER = 'Qualquer profissional';

export function TelaProfissional() {
  const roteador = useRouter();
  const { cliente } = useSessao();
  const { barbeariaId, escolhas, despachar } = useAgendamento();
  const [recado, setRecado] = useState<string | null>(null);
  // Só ao abrir o passo sem o anterior: perder a escolha depois não tira a pessoa da tela.
  const [semServicos] = useState(() => escolhas.servicos.length === 0);

  const buscar = useCallback(
    () =>
      buscarTodas((pagina) =>
        cliente.listarProfissionais(barbeariaId, { pagina, tamanho: TAMANHO_DA_PAGINA }),
      ),
    [cliente, barbeariaId],
  );
  // Quem saiu da lista (desativado) ou deixou de fazer algum serviço deixa de estar escolhido.
  const atual = escolhas.profissional?.id;
  const servicos = escolhas.servicos;
  const aoCarregar = useCallback(
    (lista: Profissional[]) => {
      if (!atual || atual === QUALQUER) return;
      const aptos = queExecutam(
        lista,
        servicos.map((s) => s.id),
      );
      if (!aptos.some((p) => p.id === atual)) {
        despachar({ tipo: 'profissional', profissional: null });
      }
    },
    [atual, servicos, despachar],
  );
  const { carga, recarregar } = useLista(buscar, aoCarregar);

  if (semServicos) return <Redirect href="/agendar" />;

  const servicoIds = servicos.map((s) => s.id);
  const aptos = carga.tipo === 'pronto' ? queExecutam(carga.dados, servicoIds) : [];

  function continuar() {
    if (!escolhas.profissional) setRecado('Escolha o profissional.');
    else {
      setRecado(null);
      roteador.push('/agendar/horario');
    }
  }

  return (
    <Tela titulo="Escolha o profissional" alinhamento="topo">
      <Recados />
      {carga.tipo === 'carregando' ? <Texto>Carregando profissionais…</Texto> : null}
      {carga.tipo === 'erro' ? (
        <>
          <Alerta>{mensagemDaConsulta(carga.erro)}</Alerta>
          <Botao rotulo="Tentar novamente" aoTocar={recarregar} />
        </>
      ) : null}
      {carga.tipo === 'pronto' && aptos.length === 0 ? (
        <Texto>
          Nenhum profissional faz todos os serviços escolhidos. Volte e mude os serviços.
        </Texto>
      ) : null}
      {aptos.length > 0 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Profissional" className="gap-4">
          <Opcao
            tipo="radio"
            rotulo={NOME_QUALQUER}
            marcado={atual === QUALQUER}
            aoTocar={() => {
              setRecado(null);
              despachar({
                tipo: 'profissional',
                profissional: { id: QUALQUER, nome: NOME_QUALQUER, servicoIds: null },
              });
            }}
          />
          {aptos.map((p) => (
            <Opcao
              key={p.id}
              tipo="radio"
              rotulo={p.nomeExibicao}
              marcado={atual === p.id}
              aoTocar={() => {
                setRecado(null);
                despachar({
                  tipo: 'profissional',
                  profissional: {
                    id: p.id,
                    nome: p.nomeExibicao,
                    servicoIds: p.servicos.map((s) => s.id),
                  },
                });
              }}
            />
          ))}
        </View>
      ) : null}
      {recado ? <Alerta>{recado}</Alerta> : null}
      {aptos.length > 0 ? <Botao rotulo="Continuar" aoTocar={continuar} /> : null}
      <BotaoVoltar />
    </Tela>
  );
}
