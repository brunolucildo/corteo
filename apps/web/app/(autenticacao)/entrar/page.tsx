import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormularioEntrar } from '../../../componentes/formulario-entrar';

export const metadata: Metadata = { title: 'Entrar · Corteo' };

export default function PaginaEntrar() {
  return (
    <main id="conteudo" className="principal">
      <h1>Entrar</h1>
      <Suspense>
        <FormularioEntrar />
      </Suspense>
    </main>
  );
}
