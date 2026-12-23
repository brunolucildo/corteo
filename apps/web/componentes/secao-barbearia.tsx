'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { AoVivo } from './ao-vivo';
import { EstadoBarbearias } from './estado-barbearias';
import { FormularioCodigo } from './formulario-codigo';
import { ROTULO_PAPEL } from './papeis';

/** Na página da conta: pede o código (sem vínculo), leva à escolha ou mostra a barbearia atual. */
export function SecaoBarbearia({ aoAvisar }: { aoAvisar: (aviso: string) => void }) {
  const roteador = useRouter();
  const { estado, selecionada } = useBarbearia();
  const titulo = useRef<HTMLHeadingElement>(null);
  const acabouDeEntrar = useRef(false);
  const precisaEscolher = estado.tipo === 'pronto' && estado.vinculos.length > 1 && !selecionada;

  useEffect(() => {
    if (precisaEscolher) roteador.replace('/area/barbearias');
  }, [precisaEscolher, roteador]);

  // O formulário some depois da primeira entrada: o foco vai para a barbearia, sem se perder.
  useEffect(() => {
    if (selecionada && acabouDeEntrar.current) {
      acabouDeEntrar.current = false;
      titulo.current?.focus();
    }
  }, [selecionada]);

  if (estado.tipo !== 'pronto') {
    return (
      <div className="pilha">
        <EstadoBarbearias />
      </div>
    );
  }
  if (estado.vinculos.length === 0) {
    return (
      <div className="pilha">
        <FormularioCodigo
          titulo="Informe o código da barbearia"
          aoEntrar={(vinculo) => {
            acabouDeEntrar.current = true;
            aoAvisar(`Você entrou na barbearia ${vinculo.barbeariaNome}.`);
          }}
        />
      </div>
    );
  }
  if (!selecionada) return null;
  return (
    <section className="cartao pilha" aria-labelledby="titulo-barbearia">
      <h2 id="titulo-barbearia" ref={titulo} tabIndex={-1}>
        Sua barbearia
      </h2>
      {/* `key`: trocar de barbearia recomeça o indicador. */}
      <AoVivo key={selecionada.barbeariaId} barbeariaId={selecionada.barbeariaId} />
      <dl className="componentes">
        <div className="componente">
          <dt>Barbearia</dt>
          <dd>{selecionada.barbeariaNome}</dd>
        </div>
        <div className="componente">
          <dt>Seu papel</dt>
          <dd>{ROTULO_PAPEL[selecionada.papel]}</dd>
        </div>
      </dl>
      <p>
        <Link href="/area/barbearias">Trocar ou adicionar barbearia</Link>
      </p>
    </section>
  );
}
