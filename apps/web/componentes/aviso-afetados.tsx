import type { AgendamentoNoAviso } from '@corteo/cliente-api';
import Link from 'next/link';
import { urlDaAgenda } from './agenda/dados-agenda';
import { formatarData } from './horarios';

/** R15: a exceção foi criada; os agendamentos listados continuam como estavam. */
export function AvisoAfetados({ itens }: { itens: AgendamentoNoAviso[] }) {
  if (itens.length === 0) return null;
  return (
    <div role="alert" className="aviso aviso-atencao">
      <p>
        <strong>
          {itens.length === 1
            ? 'Há 1 agendamento neste período.'
            : `Há ${itens.length} agendamentos neste período.`}
        </strong>{' '}
        Nada foi cancelado nem movido.
      </p>
      <ul>
        {itens.map((item) => (
          <li key={item.id}>
            <Link href={urlDaAgenda({ data: item.data, agendamento: item.id })}>
              {formatarData(item.data)} às {item.hora}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
