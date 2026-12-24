'use client';

import type { Agenda, ContagemPorDia, EventoTempoReal, Resultado } from '@corteo/cliente-api';
import { useCallback, useEffect, useRef } from 'react';
import { cliente } from '../../sessao/cliente';
import { useCarga } from '../usar-carga';
import { afeta, type EstadoDaUrl, type Recorte } from './dados-agenda';

export type DadosDaTela =
  { tipo: 'agenda'; agenda: Agenda } | { tipo: 'mes'; contagem: ContagemPorDia };

/** Eventos chegam em rajadas (agendamento e disponibilidade): uma reconsulta por rajada. */
const AGRUPAMENTO_MS = 300;

function recorteDe(dados: DadosDaTela, profissionalId: string): Recorte {
  if (dados.tipo === 'agenda') {
    return { de: dados.agenda.de, ate: dados.agenda.ate, profissionalId };
  }
  const { dias } = dados.contagem;
  return { de: dias[0]?.data ?? '', ate: dias.at(-1)?.data ?? '', profissionalId };
}

/** Carga da visão atual e reação ao vivo; uma falha ao atualizar mantém o que está na tela. */
export function useAgenda(
  barbeariaId: string,
  { visao, data, profissionalId, servicoId, status }: EstadoDaUrl,
  aoProibir: () => Promise<void>,
) {
  const mes = visao === 'mes';
  // Na visão de dia e semana, serviço e status são filtrados na tela.
  const filtroDoMes = mes ? servicoId : '';
  const statusDoMes = mes ? status : '';
  const buscar = useCallback(async (): Promise<Resultado<DadosDaTela>> => {
    const profissional = profissionalId === '' ? {} : { profissionalId };
    if (visao === 'mes') {
      const r = await cliente.contarAgendamentosPorDia(barbeariaId, {
        ...profissional,
        ...(data === null ? {} : { mes: data.slice(0, 7) }),
        ...(filtroDoMes === '' ? {} : { servicoId: filtroDoMes }),
        ...(statusDoMes === '' ? {} : { status: statusDoMes }),
      });
      return r.ok ? { ok: true, dados: { tipo: 'mes', contagem: r.dados } } : r;
    }
    const r = await cliente.consultarAgenda(barbeariaId, {
      ...profissional,
      visao,
      ...(data === null ? {} : { data }),
    });
    return r.ok ? { ok: true, dados: { tipo: 'agenda', agenda: r.dados } } : r;
  }, [barbeariaId, visao, data, profissionalId, filtroDoMes, statusDoMes]);

  const { carga, carregar, desatualizada } = useCarga(buscar, aoProibir, { preservar: true });
  const atualizar = useCallback(() => carregar(true), [carregar]);

  const atual = useRef({ carga, atualizar, profissionalId });
  atual.current = { carga, atualizar, profissionalId };
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (espera.current) clearTimeout(espera.current);
    },
    [],
  );

  const aoEvento = useCallback((evento: EventoTempoReal) => {
    const { carga: naTela, profissionalId: filtrado } = atual.current;
    if (evento.tipo === 'conexao.encerrada') return;
    if (naTela.tipo === 'pronto' && !afeta(evento, recorteDe(naTela.dados, filtrado))) return;
    espera.current ??= setTimeout(() => {
      espera.current = null;
      void atual.current.atualizar();
    }, AGRUPAMENTO_MS);
  }, []);

  return { carga, carregar, atualizar, desatualizada, aoEvento };
}
