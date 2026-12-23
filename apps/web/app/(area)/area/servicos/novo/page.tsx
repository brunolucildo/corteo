import type { Metadata } from 'next';
import { PaginaFormularioServico } from '../../../../../componentes/pagina-formulario-servico';

export const metadata: Metadata = { title: 'Novo serviço · Corteo' };

export default function PaginaNovoServico() {
  return <PaginaFormularioServico id={null} />;
}
