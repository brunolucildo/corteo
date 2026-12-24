'use client';

import type { AgendamentoDetalhado } from '@corteo/cliente-api';
import { useState, type FormEvent } from 'react';
import { cliente } from '../../sessao/cliente';
import { errosDoAgendamento } from './dados-agenda';

interface Propriedades {
  barbeariaId: string;
  id: string;
  aoCancelado: (agendamento: AgendamentoDetalhado) => void;
  aoVoltar: () => void;
  aoProibir: () => Promise<void>;
}

/** Confirmação com motivo opcional, visível só a administradores (R7). */
export function CancelarAgendamento(propriedades: Propriedades) {
  const { barbeariaId, id, aoCancelado, aoVoltar, aoProibir } = propriedades;
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    const r = await cliente.cancelarAgendamento(barbeariaId, id, motivo.trim() || undefined);
    setEnviando(false);
    if (r.ok) {
      aoCancelado(r.dados);
      return;
    }
    if (r.erro.tipo === 'nao_autenticado') return;
    setErro(
      r.erro.tipo === 'validacao' && r.erro.erros.length === 0
        ? 'Este agendamento não pode mais ser cancelado.'
        : r.erro.tipo === 'validacao'
          ? r.erro.erros[0]!.mensagem
          : errosDoAgendamento(r.erro).geral,
    );
    if (r.erro.tipo === 'proibido') await aoProibir();
  }

  return (
    <form
      method="post"
      className="formulario pilha"
      aria-label="Cancelar agendamento"
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <div role="alert" className="alerta-erro" hidden={erro === null}>
        {erro}
      </div>
      <p>O horário volta a ficar livre.</p>
      <div className="campo">
        <label htmlFor="motivo-cancelamento">Motivo (opcional)</label>
        <p id="motivo-ajuda" className="ajuda">
          Visível só para administradores. Não informe dados de saúde.
        </p>
        <textarea
          id="motivo-cancelamento"
          rows={2}
          maxLength={200}
          autoFocus
          aria-describedby="motivo-ajuda"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </div>
      <div className="acoes">
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Cancelando…' : 'Confirmar cancelamento'}
        </button>
        <button type="button" className="botao botao-secundario" onClick={aoVoltar}>
          Voltar
        </button>
      </div>
    </form>
  );
}
