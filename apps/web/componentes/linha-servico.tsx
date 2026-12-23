'use client';

import type { Servico } from '@corteo/cliente-api';
import Link from 'next/link';
import { useState } from 'react';
import { Ativacao } from './ativacao';
import { formatarReais } from './dinheiro';

interface Propriedades {
  servico: Servico;
  ocupado: boolean;
  /** Devolve a mensagem de erro, ou `null` se não há o que mostrar na linha. */
  aoAlternar: (servico: Servico, ativo: boolean) => Promise<string | null>;
}

export function LinhaServico({ servico, ocupado, aoAlternar }: Propriedades) {
  const [erro, setErro] = useState<string | null>(null);
  const { id, nome, categoria, ativo, tempoAdicionalMinutos } = servico;
  return (
    <li className="sessao">
      <div>
        <p className="sessao-agente">
          {nome}
          <span className="selo">{ativo ? 'Ativo' : 'Inativo'}</span>
        </p>
        <p className="sessao-data">
          {categoria.nome} · {formatarReais(servico.precoCentavos)} · {servico.duracaoMinutos} min
          {tempoAdicionalMinutos > 0 && ` (+${tempoAdicionalMinutos} min de intervalo)`}
        </p>
      </div>
      <div className="acoes">
        <Link href={`/area/servicos/${id}`} aria-label={`Editar serviço ${nome}`}>
          Editar
        </Link>
        <Ativacao
          ativo={ativo}
          ocupado={ocupado}
          alvo={`serviço ${nome}`}
          aoAlternar={async (valor) => {
            setErro(null);
            setErro(await aoAlternar(servico, valor));
          }}
        />
      </div>
      {erro && (
        <p role="alert" className="erro-linha">
          {erro}
        </p>
      )}
    </li>
  );
}
