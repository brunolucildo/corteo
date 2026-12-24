import type { Servico } from '@corteo/cliente-api';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { buscarTodas, TAMANHO_DA_PAGINA } from '../../agendamento/buscar-todas';
import { formatarReais } from '../../agendamento/dinheiro';
import { MAXIMO_SERVICOS } from '../../agendamento/escolhas';
import { mensagemDaConsulta } from '../../agendamento/mensagens';
import { useAgendamento } from '../../agendamento/provedor-agendamento';
import { useLista } from '../../agendamento/usar-lista';
import { Botao } from '../../componentes/botao';
import { Opcao } from '../../componentes/opcao';
import { Tela } from '../../componentes/tela';
import { Alerta, Texto } from '../../componentes/texto';
import { useSessao } from '../../sessao/provedor-sessao';
import { BotaoVoltar, Recados } from './comum';

/** Na ordem em que a API devolve os serviços. */
function porCategoria(servicos: Servico[]) {
  const grupos = new Map<string, { nome: string; servicos: Servico[] }>();
  for (const servico of servicos) {
    const { id, nome } = servico.categoria;
    const grupo = grupos.get(id) ?? { nome, servicos: [] };
    grupo.servicos.push(servico);
    grupos.set(id, grupo);
  }
  return [...grupos];
}

export function TelaServicos() {
  const roteador = useRouter();
  const { cliente } = useSessao();
  const { barbeariaId, escolhas, despachar } = useAgendamento();
  const [recado, setRecado] = useState<string | null>(null);

  const buscar = useCallback(
    () =>
      buscarTodas((pagina) =>
        cliente.listarServicos(barbeariaId, { pagina, tamanho: TAMANHO_DA_PAGINA }),
      ),
    [cliente, barbeariaId],
  );
  const aoCarregar = useCallback(
    (servicos: Servico[]) => despachar({ tipo: 'catalogo', servicos }),
    [despachar],
  );
  const { carga, recarregar } = useLista(buscar, aoCarregar);

  const marcados = new Set(escolhas.servicos.map((s) => s.id));

  function alternar(servico: Servico) {
    const cheio = !marcados.has(servico.id) && marcados.size >= MAXIMO_SERVICOS;
    setRecado(cheio ? `Escolha no máximo ${MAXIMO_SERVICOS} serviços.` : null);
    despachar({ tipo: 'alternar_servico', servico });
  }

  function continuar() {
    if (marcados.size === 0) setRecado('Escolha pelo menos um serviço.');
    else {
      setRecado(null);
      roteador.push('/agendar/profissional');
    }
  }

  return (
    <Tela titulo="Escolha os serviços" alinhamento="topo">
      <Recados />
      {carga.tipo === 'carregando' ? <Texto>Carregando serviços…</Texto> : null}
      {carga.tipo === 'erro' ? (
        <>
          <Alerta>{mensagemDaConsulta(carga.erro)}</Alerta>
          <Botao rotulo="Tentar novamente" aoTocar={recarregar} />
        </>
      ) : null}
      {carga.tipo === 'pronto' && carga.dados.length === 0 ? (
        <Texto>Esta barbearia ainda não tem serviços para agendar.</Texto>
      ) : null}
      {carga.tipo === 'pronto'
        ? porCategoria(carga.dados).map(([id, grupo]) => (
            <View key={id} className="gap-2">
              <Text
                accessibilityRole="header"
                className="text-lg font-semibold text-texto dark:text-escuro-texto"
              >
                {grupo.nome}
              </Text>
              {grupo.servicos.map((servico) => (
                <Opcao
                  key={servico.id}
                  tipo="checkbox"
                  rotulo={servico.nome}
                  detalhe={`${formatarReais(servico.precoCentavos)} · ${servico.duracaoMinutos} min`}
                  marcado={marcados.has(servico.id)}
                  aoTocar={() => alternar(servico)}
                />
              ))}
            </View>
          ))
        : null}
      {recado ? <Alerta>{recado}</Alerta> : null}
      {carga.tipo === 'pronto' && carga.dados.length > 0 ? (
        <Botao rotulo="Continuar" aoTocar={continuar} />
      ) : null}
      <BotaoVoltar />
    </Tela>
  );
}
