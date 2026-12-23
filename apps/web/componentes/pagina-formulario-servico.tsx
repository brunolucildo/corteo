'use client';

import type { Resultado, Servico, Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useCallback } from 'react';
import { cliente } from '../sessao/cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { FormularioServico } from './formulario-servico';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { useCarga } from './usar-carga';
import { useCategorias } from './usar-categorias';

function Conteudo({ barbearia, id }: { barbearia: Vinculo; id: string | null }) {
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);

  // Na edição, traz o serviço e a categoria atual dele (que pode estar inativa).
  const buscar = useCallback(async (): Promise<
    Resultado<{ servico: Servico | null; atualAtiva: boolean }>
  > => {
    if (id === null) return { ok: true, dados: { servico: null, atualAtiva: true } };
    const servico = await cliente.consultarServico(barbeariaId, id);
    if (!servico.ok) return servico;
    const categoria = await cliente.consultarCategoria(barbeariaId, servico.dados.categoria.id);
    if (!categoria.ok) return categoria;
    return { ok: true, dados: { servico: servico.dados, atualAtiva: categoria.dados.ativa } };
  }, [barbeariaId, id]);
  const { carga, carregar } = useCarga(buscar, revalidar);
  const { carga: categorias, carregar: recarregarCategorias } = useCategorias(
    barbeariaId,
    'ativos',
    revalidar,
  );

  if (carga.tipo === 'erro' && carga.erro.tipo === 'nao_encontrado') {
    return (
      <div role="alert" className="cartao cartao-erro">
        <h2>Serviço não encontrado</h2>
        <p>
          <Link href="/area/servicos">Voltar para Serviços</Link>
        </p>
      </div>
    );
  }
  if (carga.tipo === 'erro' || categorias.tipo === 'erro') {
    return (
      <ErroDeCarga
        titulo="Não foi possível carregar o cadastro"
        aoRepetir={() => {
          void carregar();
          void recarregarCategorias();
        }}
      />
    );
  }
  if (carga.tipo === 'carregando' || categorias.tipo === 'carregando') {
    return <Carregando texto="Carregando o cadastro…" />;
  }

  const { servico, atualAtiva } = carga.dados;
  const opcoes = categorias.dados.itens.map((c) => ({ id: c.id, rotulo: c.nome }));
  if (servico && !opcoes.some((o) => o.id === servico.categoria.id)) {
    const { id: atual, nome } = servico.categoria;
    opcoes.push({ id: atual, rotulo: atualAtiva ? nome : `${nome} (inativa)` });
  }
  if (opcoes.length === 0) {
    return (
      <div className="cartao">
        <h2>Crie uma categoria primeiro</h2>
        <p>Todo serviço pertence a uma categoria ativa.</p>
        <p>
          <Link href="/area/categorias">Ir para Categorias</Link>
        </p>
      </div>
    );
  }
  return (
    <FormularioServico
      barbeariaId={barbeariaId}
      servico={servico}
      categorias={opcoes}
      aoProibir={revalidar}
    />
  );
}

export function PaginaFormularioServico({ id }: { id: string | null }) {
  return (
    <GuardaAdministrador
      titulo={id === null ? 'Novo serviço' : 'Editar serviço'}
      recurso="o cadastro de serviços"
    >
      {(barbearia) => <Conteudo key={id ?? 'novo'} barbearia={barbearia} id={id} />}
    </GuardaAdministrador>
  );
}
