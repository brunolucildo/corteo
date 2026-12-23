import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListaProfissionais } from '../../../../componentes/lista-profissionais';

export const metadata: Metadata = { title: 'Profissionais · Corteo' };

export default function PaginaProfissionais() {
  return (
    <Suspense>
      <ListaProfissionais />
    </Suspense>
  );
}
