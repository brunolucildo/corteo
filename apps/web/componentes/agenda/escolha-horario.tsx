'use client';

import type { ErroApi } from '@corteo/cliente-api';
import { useCallback, useEffect, useRef } from 'react';
import { cliente } from '../../sessao/cliente';
import { mensagemGeral } from '../../sessao/mensagens';
import { formatarData } from '../horarios';
import { useCarga } from '../usar-carga';

interface Propriedades {
  barbeariaId: string;
  data: string;
  servicoIds: string[];
  /** Id ou `qualquer`. */
  profissionalId: string;
  /** Na edição: o próprio agendamento não ocupa o horário. */
  desconsiderar?: string;
  /** `''`: manter o atual; `null`: nenhum escolhido. */
  valor: string | null;
  /** Na edição, a opção de não mexer no horário (que pode estar fora da grade). */
  manter?: string;
  /** Muda para reconsultar depois de uma recusa. */
  versao: number;
  erro?: string | undefined;
  aoEscolher: (inicio: string) => void;
  aoMudarData: (data: string) => void;
  aoProibir: () => Promise<void>;
}

const mensagemDaConsulta = (erro: ErroApi): string =>
  erro.tipo === 'validacao'
    ? (erro.erros[0]?.mensagem ?? 'Não há horários para esta combinação.')
    : mensagemGeral(erro);

function Horarios(propriedades: Propriedades) {
  const { barbeariaId, data, servicoIds, profissionalId, desconsiderar, valor } = propriedades;
  const { versao, aoEscolher, aoMudarData, aoProibir } = propriedades;
  const servicos = servicoIds.join(',');
  const buscar = useCallback(
    () =>
      cliente.consultarHorariosDisponiveis(barbeariaId, {
        data,
        servicoIds: servicos,
        profissionalId,
        ...(desconsiderar ? { desconsiderarAgendamentoId: desconsiderar } : {}),
      }),
    [barbeariaId, data, servicos, profissionalId, desconsiderar],
  );
  const { carga, carregar } = useCarga(buscar, aoProibir);

  const versaoCarregada = useRef(versao);
  useEffect(() => {
    if (versaoCarregada.current === versao) return;
    versaoCarregada.current = versao;
    void carregar();
  }, [versao, carregar]);

  if (carga.tipo === 'carregando') return <p role="status">Carregando horários…</p>;
  if (carga.tipo === 'erro') {
    return (
      <div role="alert">
        <p className="erro-campo">{mensagemDaConsulta(carga.erro)}</p>
        <button type="button" className="botao botao-secundario" onClick={() => void carregar()}>
          Tentar novamente
        </button>
      </div>
    );
  }
  const { inicios, proximoDiaDisponivel } = carga.dados;
  if (inicios.length === 0) {
    return (
      <div role="status">
        <p>Sem horários livres em {formatarData(data)}.</p>
        {proximoDiaDisponivel && (
          <button
            type="button"
            className="botao botao-secundario"
            onClick={() => aoMudarData(proximoDiaDisponivel)}
          >
            Ir para {formatarData(proximoDiaDisponivel)}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="horas">
      {inicios.map((horario) => (
        <label key={horario.inicio} className="hora">
          <input
            type="radio"
            name="inicio"
            value={horario.inicio}
            checked={valor === horario.inicio}
            onChange={() => aoEscolher(horario.inicio)}
          />
          {horario.hora}
        </label>
      ))}
    </div>
  );
}

export function EscolhaHorario(propriedades: Propriedades) {
  const { data, servicoIds, profissionalId, manter, valor, erro, aoEscolher } = propriedades;
  return (
    <fieldset className="aceites" aria-describedby={erro ? 'inicio-erro' : undefined}>
      <legend>Horário</legend>
      {manter && (
        <label className="hora">
          <input
            type="radio"
            name="inicio"
            value=""
            checked={valor === ''}
            onChange={() => aoEscolher('')}
          />
          {manter}
        </label>
      )}
      {data === '' || servicoIds.length === 0 ? (
        <p>Escolha os serviços e a data para ver os horários.</p>
      ) : (
        <Horarios key={`${data}|${profissionalId}|${servicoIds.join(',')}`} {...propriedades} />
      )}
      {erro && (
        <p id="inicio-erro" className="erro-campo">
          {erro}
        </p>
      )}
    </fieldset>
  );
}
