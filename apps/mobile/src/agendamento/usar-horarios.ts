import type { ErroApi, HorariosDisponiveis } from '@corteo/cliente-api';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSessao } from '../sessao/provedor-sessao';
import { campoRecusado } from './mensagens';
import { useAgendamento } from './provedor-agendamento';

export type CargaDeHorarios =
  | { tipo: 'carregando' }
  | { tipo: 'erro'; erro: ErroApi }
  /** `desatualizado`: a reconsulta falhou e a lista é a anterior. */
  | { tipo: 'pronto'; dados: HorariosDisponiveis; desatualizado: boolean };

/** Junta a rajada de eventos numa consulta só. */
export const ESPERA_AO_VIVO_MS = 300;

export const HORARIO_SUMIU = 'O horário que você escolheu não está mais livre.';

/**
 * Horários da escolha atual. Sem dia escolhido, a API responde com o hoje da barbearia, que passa a
 * ser o primeiro dia da janela. Só a última resposta vale.
 */
export function useHorarios(ativo: boolean): {
  carga: CargaDeHorarios;
  recarregar: () => void;
  reconsultarEmBreve: () => void;
} {
  const { cliente } = useSessao();
  const { barbeariaId, escolhas, despachar, enviando, tratarProibido } = useAgendamento();
  const { data, horario } = escolhas;
  const servicoIds = escolhas.servicos.map((s) => s.id).join(',');
  const profissionalId = escolhas.profissional?.id;
  const chave = `${servicoIds}|${profissionalId}|${data}`;

  const [estado, setEstado] = useState<{ chave: string; carga: CargaDeHorarios }>({
    chave,
    carga: { tipo: 'carregando' },
  });
  const pedido = useRef(0);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const escolhido = useRef(horario);
  const noAr = useRef(enviando);
  useEffect(() => {
    escolhido.current = horario;
    noAr.current = enviando;
  }, [horario, enviando]);

  const carregar = useCallback(async () => {
    if (!profissionalId || servicoIds === '') return;
    const meu = ++pedido.current;
    setEstado((atual) =>
      atual.chave === chave && atual.carga.tipo === 'pronto'
        ? atual
        : { chave, carga: { tipo: 'carregando' } },
    );
    const resultado = await cliente.consultarHorariosDisponiveis(barbeariaId, {
      servicoIds,
      profissionalId,
      ...(data === null ? {} : { data }),
    });
    if (meu !== pedido.current) return;
    if (resultado.ok) {
      const { dados } = resultado;
      // Sem dia pedido, a resposta é o hoje da barbearia, que muda na virada do dia.
      if (data === null) despachar({ tipo: 'hoje', hoje: dados.data });
      setEstado({ chave, carga: { tipo: 'pronto', dados, desatualizado: false } });
      // Com um envio no ar, quem ocupou o horário pode ser ele mesmo.
      const marcado = noAr.current ? null : escolhido.current;
      if (marcado && !dados.inicios.some((i) => i.inicio === marcado.inicio)) {
        despachar({ tipo: 'horario', horario: null });
        despachar({ tipo: 'aviso', aviso: HORARIO_SUMIU });
      }
      return;
    }
    const { erro } = resultado;
    if (data !== null && campoRecusado(erro) === 'data') {
      despachar({ tipo: 'janela_vencida' });
    } else if (!tratarProibido(erro) && erro.tipo !== 'nao_autenticado') {
      // Sem resposta, a lista anterior ainda serve; uma recusa a invalida.
      setEstado((atual) =>
        erro.tipo === 'indisponivel' && atual.chave === chave && atual.carga.tipo === 'pronto'
          ? { chave, carga: { ...atual.carga, desatualizado: true } }
          : { chave, carga: { tipo: 'erro', erro } },
      );
    }
  }, [cliente, barbeariaId, servicoIds, profissionalId, data, chave, despachar, tratarProibido]);

  useEffect(() => {
    if (!ativo) return undefined;
    void carregar();
    return () => {
      clearTimeout(espera.current);
      // Saiu do passo ou mudou a escolha: a resposta do pedido no ar não vale mais.
      pedido.current += 1;
    };
  }, [ativo, carregar]);

  const reconsultarEmBreve = useCallback(() => {
    clearTimeout(espera.current);
    espera.current = setTimeout(() => void carregar(), ESPERA_AO_VIVO_MS);
  }, [carregar]);

  return {
    // A resposta de outra escolha não é mostrada.
    carga: estado.chave === chave ? estado.carga : { tipo: 'carregando' },
    recarregar: () => void carregar(),
    reconsultarEmBreve,
  };
}
