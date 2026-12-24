import type { Agenda } from '@corteo/cliente-api';
import Link from 'next/link';
import type { Filtro } from './dados-agenda';
import { LinhaDoTempo, type AcoesDaGrade } from './linha-do-tempo';

/** Uma coluna por profissional. */
export function AgendaDoDia({
  agenda,
  filtro,
  ...acoes
}: AcoesDaGrade & { agenda: Agenda; filtro: Filtro }) {
  if (agenda.profissionais.length === 0) {
    return (
      <div className="cartao">
        <p>
          Nenhum profissional para mostrar.{' '}
          <Link href="/area/profissionais">Ver profissionais</Link>
        </p>
      </div>
    );
  }
  const colunas = agenda.profissionais.flatMap((profissional) =>
    profissional.dias.map((dia) => ({
      chave: `${profissional.id}-${dia.data}`,
      titulo: profissional.ativo ? profissional.nome : `${profissional.nome} (inativo)`,
      profissional,
      dia,
      agendamentos: agenda.agendamentos.filter((a) => a.profissional.id === profissional.id),
    })),
  );
  return (
    <LinhaDoTempo
      colunas={colunas}
      fuso={agenda.fuso}
      hoje={agenda.hoje}
      filtro={filtro}
      {...acoes}
    />
  );
}
