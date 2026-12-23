import Link from 'next/link';

export function ClienteNaoEncontrado() {
  return (
    <div role="alert" className="cartao cartao-erro">
      <h2>Cliente não encontrado</h2>
      <p>
        <Link href="/area/clientes">Voltar para Clientes</Link>
      </p>
    </div>
  );
}
