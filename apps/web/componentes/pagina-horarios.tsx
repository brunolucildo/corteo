'use client';

import type { Vinculo } from '@corteo/cliente-api';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { cliente } from '../sessao/cliente';
import { Carregando, ErroDeCarga } from './estados-carga';
import { ExcecoesDeHorario } from './excecoes-horarios';
import { GuardaAdministrador, useRevalidarVinculo } from './guarda-administrador';
import { JornadaSemanal } from './jornada-semanal';
import { SemanaDisponivel } from './semana-disponivel';
import { useCarga } from './usar-carga';

function Conteudo({ barbearia, id }: { barbearia: Vinculo; id: string }) {
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  // Cada gravação avança a versão, e a semana é consultada de novo.
  const [versao, setVersao] = useState(0);
  const aoGravar = useCallback(() => setVersao((atual) => atual + 1), []);
  const buscar = useCallback(
    () => cliente.consultarProfissional(barbeariaId, id),
    [barbeariaId, id],
  );
  const { carga, carregar } = useCarga(buscar, revalidar);

  if (carga.tipo === 'carregando') return <Carregando texto="Carregando o profissional…" />;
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
  if (carga.tipo === 'erro') {
    return (
      <ErroDeCarga
        titulo="Não foi possível carregar o profissional"
        aoRepetir={() => void carregar()}
      />
    );
  }

  const { nomeExibicao, ativo } = carga.dados;
  const comum = { barbeariaId, profissionalId: carga.dados.id, aoProibir: revalidar };
  return (
    <>
      <p className="introducao">
        Horários de {nomeExibicao}
        {ativo ? '' : ' (inativo)'} em {barbearia.barbeariaNome}. Cada regra é salva separadamente.
      </p>
      <p className="filtros atalhos">
        <Link href={`/area/profissionais/${carga.dados.id}`}>Editar cadastro</Link>
        <Link href="/area/profissionais">Voltar para Profissionais</Link>
      </p>
      <SemanaDisponivel {...comum} versao={versao} />
      <JornadaSemanal {...comum} aoGravar={aoGravar} />
      <ExcecoesDeHorario {...comum} aoGravar={aoGravar} />
    </>
  );
}

export function PaginaHorarios({ id }: { id: string }) {
  return (
    <GuardaAdministrador titulo="Horários" recurso="a configuração de horários">
      {(barbearia) => <Conteudo key={id} barbearia={barbearia} id={id} />}
    </GuardaAdministrador>
  );
}
