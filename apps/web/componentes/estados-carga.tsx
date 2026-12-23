/** Esqueleto de carregamento; o texto é o que os leitores de tela anunciam. */
export function Carregando({ texto }: { texto: string }) {
  return (
    <div role="status" className="cartao">
      <p>{texto}</p>
      <span className="esqueleto" aria-hidden="true" />
      <span className="esqueleto" aria-hidden="true" />
    </div>
  );
}

export function ErroDeCarga({ titulo, aoRepetir }: { titulo: string; aoRepetir: () => void }) {
  return (
    <div role="alert" className="cartao cartao-erro">
      <h2>{titulo}</h2>
      <p>Tente novamente em instantes.</p>
      <button type="button" className="botao" onClick={aoRepetir}>
        Tentar novamente
      </button>
    </div>
  );
}
