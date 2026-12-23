import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListaClientes } from '../../../../componentes/lista-clientes';

export const metadata: Metadata = { title: 'Clientes · Corteo' };

export default function PaginaClientes() {
  return (
    <Suspense>
      <ListaClientes />
    </Suspense>
  );
}
