import type { ContagemPorDia } from '@corteo/cliente-api';
import type { CSSProperties } from 'react';
import { formatarDataComDia, NOMES_DOS_DIAS } from '../horarios';
import { nomeDoMes } from './dados-agenda';

const texto = (total: number): string =>
  total === 0 ? 'sem agendamentos' : total === 1 ? '1 agendamento' : `${total} agendamentos`;

/** Total por dia; escolher o dia abre a visão do dia. */
export function AgendaDoMes({
  contagem,
  aoAbrirDia,
}: {
  contagem: ContagemPorDia;
  aoAbrirDia: (data: string) => void;
}) {
  const { dias, hoje, mes } = contagem;
  const primeiro = dias[0] ? new Date(`${dias[0].data}T00:00:00Z`).getUTCDay() : 0;
  return (
    <div className="mes">
      <div className="mes-semana" aria-hidden="true">
        {NOMES_DOS_DIAS.map((nome) => (
          <span key={nome}>{nome.slice(0, 3)}</span>
        ))}
      </div>
      <ol aria-label={`Dias de ${nomeDoMes(mes)}`}>
        {dias.map(({ data, total }, indice) => (
          <li
            key={data}
            style={indice === 0 ? ({ '--coluna': primeiro + 1 } as CSSProperties) : undefined}
          >
            <button
              type="button"
              className="mes-dia"
              data-total={total}
              aria-current={data === hoje ? 'date' : undefined}
              aria-label={`${formatarDataComDia(data)}: ${texto(total)}`}
              onClick={() => aoAbrirDia(data)}
            >
              <strong>{Number(data.slice(8))}</strong>
              <span>{texto(total)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
