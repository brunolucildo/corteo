import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PaginaHorarios } from '../../../../../../componentes/pagina-horarios';

export const metadata: Metadata = { title: 'Horários do profissional · Corteo' };

export default async function PaginaHorariosDoProfissional({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense>
      <PaginaHorarios id={id} />
    </Suspense>
  );
}
