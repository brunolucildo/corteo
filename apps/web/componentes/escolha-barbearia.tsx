'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { EstadoBarbearias } from './estado-barbearias';
import { FormularioCodigo } from './formulario-codigo';
import { ROTULO_PAPEL } from './papeis';

export function EscolhaBarbearia() {
  const roteador = useRouter();
  const { estado, selecionada, escolher } = useBarbearia();
  const [aviso, setAviso] = useState<string | null>(null);

  function usar(barbeariaId: string) {
    escolher(barbeariaId);
    roteador.push('/area');
  }

  return (
    <main id="conteudo" className="principal">
      <h1>Barbearias</h1>
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      <EstadoBarbearias />
      {estado.tipo === 'pronto' && estado.vinculos.length > 0 && (
        <>
          <p>Escolha a barbearia que você quer usar.</p>
          <ul className="sessoes pilha" aria-label="Suas barbearias">
            {estado.vinculos.map((vinculo) => {
              const atual = vinculo.barbeariaId === selecionada?.barbeariaId;
              return (
                <li key={vinculo.barbeariaId} className="sessao" data-atual={atual}>
                  <div>
                    <p className="sessao-agente">
                      {vinculo.barbeariaNome}
                      {atual && <span className="selo">Selecionada</span>}
                    </p>
                    <p className="sessao-data">{ROTULO_PAPEL[vinculo.papel]}</p>
                  </div>
                  <button
                    type="button"
                    className="botao botao-secundario"
                    aria-label={`Escolher barbearia ${vinculo.barbeariaNome}`}
                    onClick={() => usar(vinculo.barbeariaId)}
                  >
                    Escolher
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {estado.tipo === 'pronto' && (
        <FormularioCodigo
          titulo={
            estado.vinculos.length === 0
              ? 'Informe o código da barbearia'
              : 'Entrar em outra barbearia'
          }
          aoEntrar={(vinculo) => setAviso(`Você entrou na barbearia ${vinculo.barbeariaNome}.`)}
        />
      )}
    </main>
  );
}
