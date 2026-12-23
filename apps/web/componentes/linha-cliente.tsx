'use client';

import type { Cliente } from '@corteo/cliente-api';
import Link from 'next/link';
import { useState } from 'react';
import { Ativacao } from './ativacao';
import { ADVERTENCIA_DESATIVAR, formatarTelefone } from './dados-cliente';

interface Propriedades {
  cliente: Cliente;
  ocupado: boolean;
  /** Devolve a mensagem de erro, ou `null` se não há o que mostrar na linha. */
  aoAlternar: (cliente: Cliente, ativo: boolean) => Promise<string | null>;
}

export function LinhaCliente({ cliente, ocupado, aoAlternar }: Propriedades) {
  const [erro, setErro] = useState<string | null>(null);
  const { id, nome, telefone, email, cpfMascarado, ativo, temConta } = cliente;
  const contato = [telefone && formatarTelefone(telefone), email].filter(Boolean).join(' · ');
  return (
    <li className="sessao">
      <div>
        <p className="sessao-agente">
          {nome}
          <span className="selo">{ativo ? 'Ativo' : 'Inativo'}</span>
        </p>
        <p className="sessao-data">{contato || 'Sem contato'}</p>
        <p className="sessao-data">
          {cpfMascarado ? `CPF ${cpfMascarado}` : 'Sem CPF'} ·{' '}
          {temConta ? 'Com conta' : 'Sem conta'}
        </p>
      </div>
      <div className="acoes">
        <Link href={`/area/clientes/${id}`} aria-label={`Ver cliente ${nome}`}>
          Ver
        </Link>
        <Link href={`/area/clientes/${id}/editar`} aria-label={`Editar cliente ${nome}`}>
          Editar
        </Link>
        <Ativacao
          ativo={ativo}
          ocupado={ocupado}
          alvo={`cliente ${nome}`}
          advertencia={ADVERTENCIA_DESATIVAR}
          aoAlternar={async (valor) => {
            setErro(null);
            setErro(await aoAlternar(cliente, valor));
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
