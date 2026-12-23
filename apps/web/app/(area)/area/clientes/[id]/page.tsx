import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DetalheCliente } from '../../../../../componentes/detalhe-cliente';

export const metadata: Metadata = { title: 'Cliente · Corteo' };

export default async function PaginaCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <DetalheCliente id={id} />
    </Suspense>
  );
}
