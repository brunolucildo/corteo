import type { Metadata } from 'next';
import { PaginaFormularioProfissional } from '../../../../../componentes/pagina-formulario-profissional';

export const metadata: Metadata = { title: 'Editar profissional · Corteo' };

export default async function PaginaEditarProfissional({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PaginaFormularioProfissional id={id} />;
}
