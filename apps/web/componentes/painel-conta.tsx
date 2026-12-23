'use client';

import { useState } from 'react';
import { useConta } from '../sessao/provedor-sessao';
import { SecaoBarbearia } from './secao-barbearia';

export function PainelConta() {
  const conta = useConta();
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <main id="conteudo" className="principal">
      <h1>Olá, {conta.nome}</h1>
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      <SecaoBarbearia aoAvisar={setAviso} />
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
