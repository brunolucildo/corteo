import type { Metadata } from 'next';
import { FormularioCadastro } from '../../../componentes/formulario-cadastro';

export const metadata: Metadata = { title: 'Criar conta · Corteo' };

export default function PaginaCadastrar() {
  return (
    <main id="conteudo" className="principal">
      <h1>Criar conta</h1>
      <FormularioCadastro />
    </main>
  );
}
