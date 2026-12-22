import { PainelSaude } from '../componentes/painel-saude';

export default function PaginaInicial() {
  return (
    <main id="conteudo" className="principal">
      <h1>Estado do sistema</h1>
      <PainelSaude />
    </main>
  );
}
