import type { Metadata } from 'next';
import { PaginaFormularioCliente } from '../../../../../../componentes/pagina-formulario-cliente';

export const metadata: Metadata = { title: 'Editar cliente · Corteo' };

export default async function PaginaEditarCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaginaFormularioCliente id={id} />;
}
