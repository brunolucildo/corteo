'use client';

import type { Profissional } from '@corteo/cliente-api';
import Link from 'next/link';
import { useState } from 'react';
import { Ativacao } from './ativacao';
import { nomeDoServico } from './dados-profissional';

interface Propriedades {
  profissional: Profissional;
  ocupado: boolean;
  /** Devolve a mensagem de erro, ou `null` se não há o que mostrar na linha. */
  aoAlternar: (profissional: Profissional, ativo: boolean) => Promise<string | null>;
}

export function LinhaProfissional({ profissional, ocupado, aoAlternar }: Propriedades) {
  const [erro, setErro] = useState<string | null>(null);
  const { id, nomeExibicao, ativo, servicos, contaAssociada } = profissional;
  return (
    <li className="sessao">
      <div>
        <p className="sessao-agente">
          {nomeExibicao}
          <span className="selo">{ativo ? 'Ativo' : 'Inativo'}</span>
        </p>
        <p className="sessao-data">
          {servicos.length === 0
            ? 'Sem serviços'
            : `Serviços: ${servicos.map(nomeDoServico).join(', ')}`}
        </p>
        <p className="sessao-data">{contaAssociada ? 'Conta associada' : 'Sem conta'}</p>
      </div>
      <div className="acoes">
        <Link href={`/area/profissionais/${id}`} aria-label={`Editar profissional ${nomeExibicao}`}>
          Editar
        </Link>
        <Link
          href={`/area/profissionais/${id}/horarios`}
          aria-label={`Horários de ${nomeExibicao}`}
        >
          Horários
        </Link>
        <Ativacao
          ativo={ativo}
          ocupado={ocupado}
          alvo={`profissional ${nomeExibicao}`}
          aoAlternar={async (valor) => {
            setErro(null);
            setErro(await aoAlternar(profissional, valor));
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
