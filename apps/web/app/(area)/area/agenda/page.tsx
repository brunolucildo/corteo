import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PaginaAgenda } from '../../../../componentes/agenda/pagina-agenda';

export const metadata: Metadata = { title: 'Agenda · Corteo' };

export default function Pagina() {
  return (
    <Suspense>
      <PaginaAgenda />
    </Suspense>
  );
}
