'use client';

import type { DiaDaJornada, MudancaDoDia } from '@corteo/cliente-api';
import { useCallback } from 'react';
import { cliente } from '../sessao/cliente';
import { DiaDaSemana } from './dia-da-jornada';
import { Carregando, ErroDeCarga } from './estados-carga';
import { useCarga } from './usar-carga';

interface Propriedades {
  barbeariaId: string;
  profissionalId: string;
  aoProibir: () => Promise<void>;
  aoGravar: () => void;
}

export function JornadaSemanal({ barbeariaId, profissionalId, aoProibir, aoGravar }: Propriedades) {
  const buscar = useCallback(
    () => cliente.consultarJornada(barbeariaId, profissionalId),
    [barbeariaId, profissionalId],
  );
  const { carga, carregar, alterarDados } = useCarga(buscar, aoProibir);

  async function salvar(diaSemana: number, mudanca: MudancaDoDia) {
    const resultado = await cliente.alterarDiaDaJornada(
      barbeariaId,
      profissionalId,
      diaSemana,
      mudanca,
    );
    if (resultado.ok) {
      const novo: DiaDaJornada = resultado.dados;
      alterarDados((jornada) => ({
        dias: jornada.dias.map((dia) => (dia.diaSemana === diaSemana ? novo : dia)),
      }));
      aoGravar();
    } else if (resultado.erro.tipo === 'proibido') {
      await aoProibir();
    }
    return resultado;
  }

  return (
    <section className="secao-horarios" aria-labelledby="titulo-jornada">
      <h2 id="titulo-jornada" className="titulo-secundario">
        Jornada semanal
      </h2>
      {carga.tipo === 'carregando' && <Carregando texto="Carregando a jornada…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar a jornada"
          aoRepetir={() => void carregar()}
        />
      )}
      {carga.tipo === 'pronto' && (
        <>
          {carga.dados.dias.every((dia) => dia.faixas.length === 0) && (
            <div className="cartao">
              <h3>Sem horário configurado</h3>
              <p>Adicione uma faixa de trabalho em um dos dias abaixo e salve o dia.</p>
            </div>
          )}
          {carga.dados.dias.map((dia) => (
            <DiaDaSemana key={dia.diaSemana} inicial={dia} aoSalvar={salvar} />
          ))}
        </>
      )}
    </section>
  );
}
