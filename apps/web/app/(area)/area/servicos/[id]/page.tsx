import type { Metadata } from 'next';
import { PaginaFormularioServico } from '../../../../../componentes/pagina-formulario-servico';

export const metadata: Metadata = { title: 'Editar serviço · Corteo' };

export default async function PaginaEditarServico({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaginaFormularioServico id={id} />;
}
