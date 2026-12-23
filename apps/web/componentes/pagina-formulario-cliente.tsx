'use client';

import type { Vinculo } from '@corteo/cliente-api';
import { useCallback } from 'react';
import { cliente as api } from '../sessao/cliente';
import { ClienteNaoEncontrado } from './cliente-nao-encontrado';
import { Carregando, ErroDeCarga } from './estados-carga';
import { FormularioCliente } from './formulario-cliente';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { useCarga } from './usar-carga';

function Edicao({ barbearia, id }: { barbearia: Vinculo; id: string }) {
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  const buscar = useCallback(() => api.consultarCliente(barbeariaId, id), [barbeariaId, id]);
  const { carga, carregar } = useCarga(buscar, revalidar);

  if (carga.tipo === 'carregando') return <Carregando texto="Carregando o cadastro…" />;
  if (carga.tipo === 'erro') {
    return carga.erro.tipo === 'nao_encontrado' ? (
      <ClienteNaoEncontrado />
    ) : (
      <ErroDeCarga
        titulo="Não foi possível carregar o cadastro"
        aoRepetir={() => void carregar()}
      />
    );
  }
  return (
    <FormularioCliente barbeariaId={barbeariaId} existente={carga.dados} aoProibir={revalidar} />
  );
}

function Criacao({ barbearia }: { barbearia: Vinculo }) {
  const revalidar = useRevalidarVinculo(barbearia.barbeariaId);
  return (
    <FormularioCliente barbeariaId={barbearia.barbeariaId} existente={null} aoProibir={revalidar} />
  );
}

export function PaginaFormularioCliente({ id }: { id: string | null }) {
  return (
    <GuardaAdministrador
      titulo={id === null ? 'Novo cliente' : 'Editar cliente'}
      recurso="o cadastro de clientes"
    >
      {(barbearia) =>
        id === null ? (
          <Criacao barbearia={barbearia} />
        ) : (
          <Edicao key={id} barbearia={barbearia} id={id} />
        )
      }
    </GuardaAdministrador>
  );
}
