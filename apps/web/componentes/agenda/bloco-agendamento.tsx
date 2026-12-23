import type { Agendamento } from '@corteo/cliente-api';
import { local, nomeDoStatus, nomesDosServicos } from './dados-agenda';

interface Propriedades {
  agendamento: Agendamento;
  fuso: string;
  /** Na semana geral o bloco precisa dizer de quem é. */
  comProfissional?: boolean;
  aoAbrir: (id: string) => void;
}

/** Botão do agendamento: hora, cliente, serviço e status entram no nome acessível. */
export function BlocoAgendamento({ agendamento, fuso, comProfissional, aoAbrir }: Propriedades) {
  const { id, inicio, fim, cliente, itens, status, profissional } = agendamento;
  return (
    <button
      type="button"
      className="bloco"
      data-agendamento={id}
      data-status={status}
      onClick={() => aoAbrir(id)}
    >
      <span className="bloco-linha">
        <strong>
          {local(inicio, fuso).hora}–{local(fim, fuso).hora}
        </strong>{' '}
        {cliente.nome}
      </span>{' '}
      <span className="bloco-linha">
        {nomesDosServicos(itens)} · {nomeDoStatus(status)}
        {comProfissional ? ` · ${profissional.nome}` : ''}
      </span>
    </button>
  );
}
