import type { Metadata } from 'next';
import { FormularioRedefinirSenha } from '../../../componentes/formulario-redefinir-senha';

export const metadata: Metadata = { title: 'Nova senha · Corteo' };

export default function PaginaRedefinirSenha() {
  return (
    <main id="conteudo" className="principal">
      <h1>Definir nova senha</h1>
      <FormularioRedefinirSenha />
    </main>
  );
}
