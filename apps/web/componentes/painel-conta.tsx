'use client';

import { useConta } from '../sessao/provedor-sessao';

export function PainelConta() {
  const conta = useConta();
  return (
    <main id="conteudo" className="principal">
      <h1>Olá, {conta.nome}</h1>
      <section className="cartao" aria-labelledby="titulo-conta">
        <h2 id="titulo-conta">Sua conta</h2>
        <dl className="componentes">
          <div className="componente">
            <dt>Nome</dt>
            <dd>{conta.nome}</dd>
          </div>
          <div className="componente">
            <dt>E-mail</dt>
            <dd>{conta.email}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
