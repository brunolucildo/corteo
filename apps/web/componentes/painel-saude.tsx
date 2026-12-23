'use client';

import { criarClienteApi } from '@corteo/cliente-api';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { componentesDoEstado, mensagemDoEstado, type EstadoTela } from './estado-saude';

const URL_API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export function PainelSaude() {
  const cliente = useMemo(() => criarClienteApi(URL_API), []);
  const [estado, setEstado] = useState<EstadoTela>({ tipo: 'carregando' });

  const consultar = useCallback(async () => {
    setEstado({ tipo: 'carregando' });
    setEstado(await cliente.obterSaude());
  }, [cliente]);

  useEffect(() => {
    void consultar();
  }, [consultar]);

  const mensagem = mensagemDoEstado(estado);
  const componentes = componentesDoEstado(estado);
  const carregando = estado.tipo === 'carregando';

  return (
    <section className={`cartao cartao-${mensagem.tom}`} aria-labelledby="titulo-estado">
      <div role="status" aria-live="polite" aria-atomic="true">
        <h2 id="titulo-estado" data-estado={estado.tipo}>
          {mensagem.titulo}
        </h2>
        <p>{mensagem.texto}</p>
      </div>
      {componentes.length > 0 && (
        <dl className="componentes">
          {componentes.map((c) => (
            <div key={c.nome} className="componente">
              <dt>{c.nome}</dt>
              <dd>{c.situacao}</dd>
            </div>
          ))}
        </dl>
      )}
      <button
        type="button"
        className="botao"
        aria-disabled={carregando}
        onClick={() => {
          if (!carregando) void consultar();
        }}
      >
        Tentar novamente
      </button>
    </section>
  );
}
