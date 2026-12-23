import type { Metadata } from 'next';
import { PaginaFormularioProfissional } from '../../../../../componentes/pagina-formulario-profissional';

export const metadata: Metadata = { title: 'Novo profissional · Corteo' };

export default function PaginaNovoProfissional() {
  return <PaginaFormularioProfissional id={null} />;
}
