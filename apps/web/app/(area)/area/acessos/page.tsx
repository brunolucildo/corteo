import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListaAcessos } from '../../../../componentes/lista-acessos';

export const metadata: Metadata = { title: 'Acessos · Corteo' };

export default function PaginaAcessos() {
  return (
    <Suspense>
      <ListaAcessos />
    </Suspense>
  );
}
