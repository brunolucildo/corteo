import Link from 'next/link';
import { PainelSaude } from '../componentes/painel-saude';

export default function PaginaInicial() {
  return (
    <main id="conteudo" className="principal">
      <h1>Estado do sistema</h1>
      <PainelSaude />
      <nav className="acesso" aria-label="Acesso">
        <Link href="/entrar">Entrar</Link>
        <Link href="/cadastrar">Criar conta</Link>
      </nav>
    </main>
  );
}
