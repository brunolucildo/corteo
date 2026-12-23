import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListaServicos } from '../../../../componentes/lista-servicos';

export const metadata: Metadata = { title: 'Serviços · Corteo' };

export default function PaginaServicos() {
  return (
    <Suspense>
      <ListaServicos />
    </Suspense>
  );
}
