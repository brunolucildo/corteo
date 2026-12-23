import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListaCategorias } from '../../../../componentes/lista-categorias';

export const metadata: Metadata = { title: 'Categorias · Corteo' };

export default function PaginaCategorias() {
  return (
    <Suspense>
      <ListaCategorias />
    </Suspense>
  );
}
