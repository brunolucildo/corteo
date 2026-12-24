'use client';

import type { Cliente } from '@corteo/cliente-api';
import { useRef, useState } from 'react';
import { cliente as api } from '../../sessao/cliente';
import { mensagemGeral } from '../../sessao/mensagens';
import { formatarTelefone } from '../dados-cliente';

export interface ClienteEscolhido {
  id: string;
  nome: string;
}

interface Propriedades {
  barbeariaId: string;
  escolhido: ClienteEscolhido | null;
  erro?: string | undefined;
  aoEscolher: (cliente: ClienteEscolhido | null) => void;
}

/** Só clientes ativos. O termo é dado pessoal: fica no estado, nunca na URL. */
export function BuscaCliente({ barbeariaId, escolhido, erro, aoEscolher }: Propriedades) {
  const [termo, setTermo] = useState('');
  const [resultados, setResultados] = useState<Cliente[] | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const pedido = useRef(0);

  async function buscar() {
    const meu = ++pedido.current;
    setFalha(null);
    const busca = termo.trim();
    const r = await api.listarClientes(barbeariaId, {
      estado: 'ativos',
      tamanho: 10,
      ...(busca === '' ? {} : { busca }),
    });
    if (meu !== pedido.current) return;
    if (r.ok) setResultados(r.dados.itens);
    else setFalha(mensagemGeral(r.erro));
  }

  if (escolhido) {
    return (
      <div className="campo">
        <p>
          Cliente: <strong>{escolhido.nome}</strong>
        </p>
        <button type="button" className="botao botao-secundario" onClick={() => aoEscolher(null)}>
          Trocar cliente
        </button>
      </div>
    );
  }

  return (
    <div className="campo">
      <label htmlFor="busca-cliente">Cliente</label>
      <input
        id="busca-cliente"
        name="clienteId"
        type="search"
        autoComplete="off"
        maxLength={120}
        placeholder="Nome, telefone ou e-mail"
        value={termo}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? 'clienteId-erro' : undefined}
        onChange={(e) => setTermo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          void buscar();
        }}
      />
      <button type="button" className="botao botao-secundario" onClick={() => void buscar()}>
        Buscar cliente
      </button>
      {erro && (
        <p id="clienteId-erro" className="erro-campo">
          {erro}
        </p>
      )}
      <div role="status">
        {falha && <p className="erro-campo">{falha}</p>}
        {resultados?.length === 0 && <p>Nenhum cliente ativo encontrado.</p>}
      </div>
      {resultados && resultados.length > 0 && (
        <ul className="escolhas" aria-label="Clientes encontrados">
          {resultados.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => aoEscolher({ id: item.id, nome: item.nome })}
              >
                {item.nome}
                {item.telefone ? ` · ${formatarTelefone(item.telefone)}` : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
