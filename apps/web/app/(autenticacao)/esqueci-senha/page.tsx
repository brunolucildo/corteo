import type { Metadata } from 'next';
import { FormularioEsqueciSenha } from '../../../componentes/formulario-esqueci-senha';

export const metadata: Metadata = { title: 'Esqueci minha senha · Corteo' };

export default function PaginaEsqueciSenha() {
  return (
    <main id="conteudo" className="principal">
      <h1>Esqueci minha senha</h1>
      <FormularioEsqueciSenha />
    </main>
  );
}
