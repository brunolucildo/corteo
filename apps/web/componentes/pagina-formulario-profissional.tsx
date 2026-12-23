'use client';

import type { Profissional, Resultado, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useCallback } from 'react';
import { cliente } from '../sessao/cliente';
import { ContaDoProfissional } from './conta-do-profissional';
import { opcoesDeServico } from './dados-profissional';
import { Carregando, ErroDeCarga } from './estados-carga';
import { FormularioProfissional } from './formulario-profissional';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { HistoricoAgendamentos } from './historico-agendamentos';
import { useCarga } from './usar-carga';
import { useTodosServicos } from './usar-servicos';

function Conteudo({ barbearia, id }: { barbearia: Vinculo; id: string | null }) {
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);

  const buscar = useCallback(async (): Promise<Resultado<Profissional | null>> => {
    if (id === null) return { ok: true, dados: null };
    return cliente.consultarProfissional(barbeariaId, id);
  }, [barbeariaId, id]);
  const { carga, carregar } = useCarga(buscar, revalidar);
  const { carga: servicos, carregar: recarregarServicos } = useTodosServicos(
    barbeariaId,
    'ativos',
    revalidar,
  );

  if (carga.tipo === 'erro' && carga.erro.tipo === 'nao_encontrado') {
    return (
      <div role="alert" className="cartao cartao-erro">
        <h2>Profissional não encontrado</h2>
        <p>
          <Link href="/area/profissionais">Voltar para Profissionais</Link>
        </p>
      </div>
    );
  }
  if (carga.tipo === 'erro' || servicos.tipo === 'erro') {
    return (
      <ErroDeCarga
        titulo="Não foi possível carregar o cadastro"
        aoRepetir={() => {
          void carregar();
          void recarregarServicos();
        }}
      />
    );
  }
  if (carga.tipo === 'carregando' || servicos.tipo === 'carregando') {
    return <Carregando texto="Carregando o cadastro…" />;
  }

  const profissional = carga.dados;
  return (
    <>
      {profissional && (
        <p className="filtros">
          <Link href={`/area/profissionais/${profissional.id}/horarios`}>Horários</Link>
        </p>
      )}
      <FormularioProfissional
        barbeariaId={barbeariaId}
        profissional={profissional}
        opcoes={opcoesDeServico(servicos.dados, profissional?.servicos ?? [])}
        aoProibir={revalidar}
        aoRecusarServicos={() => void recarregarServicos(true)}
      />
      {profissional && (
        <ContaDoProfissional
          barbearia={barbearia}
          profissionalId={profissional.id}
          associadaInicial={profissional.contaAssociada === true}
          aoProibir={revalidar}
        />
      )}
      {profissional && (
        <HistoricoAgendamentos
          barbeariaId={barbeariaId}
          filtro={{ profissionalId: profissional.id }}
          aoProibir={revalidar}
        />
      )}
    </>
  );
}

export function PaginaFormularioProfissional({ id }: { id: string | null }) {
  return (
    <GuardaAdministrador
      titulo={id === null ? 'Novo profissional' : 'Editar profissional'}
      recurso="o cadastro de profissionais"
    >
      {(barbearia) => <Conteudo key={id ?? 'novo'} barbearia={barbearia} id={id} />}
    </GuardaAdministrador>
  );
}
