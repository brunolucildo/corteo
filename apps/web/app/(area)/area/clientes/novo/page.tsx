import type { Metadata } from 'next';
import { PaginaFormularioCliente } from '../../../../../componentes/pagina-formulario-cliente';

export const metadata: Metadata = { title: 'Novo cliente · Corteo' };

export default function PaginaNovoCliente() {
  return <PaginaFormularioCliente id={null} />;
}
