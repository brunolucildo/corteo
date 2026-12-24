import type { Agendamento } from '@corteo/cliente-api';
import type { CSSProperties } from 'react';
import { BlocoAgendamento } from './bloco-agendamento';
import {
  comRaias,
  horaDeMinutos,
  limitesDaGrade,
  NOMES_DOS_INDISPONIVEIS,
  trechosDoDia,
  type DiaDaAgenda,
  type Filtro,
  type Trecho,
} from './dados-agenda';

export interface Coluna {
  chave: string;
  titulo: string;
  profissional: { id: string; nome: string; ativo: boolean };
  dia: DiaDaAgenda;
  agendamentos: Agendamento[];
}

export interface AcoesDaGrade {
  aoAbrir: (id: string) => void;
  aoCriar: (inicial: { data: string; profissionalId: string }) => void;
}

interface Propriedades extends AcoesDaGrade {
  colunas: Coluna[];
  fuso: string;
  hoje: string;
  filtro: Filtro;
}

/** Trecho menor que isto não vira botão: o alvo ficaria abaixo de 24 px. */
const MINIMO_PARA_AGENDAR = 15;

function Conteudo({
  trecho,
  coluna,
  podeAgendar,
  fuso,
  aoAbrir,
  aoCriar,
}: AcoesDaGrade & { trecho: Trecho; coluna: Coluna; podeAgendar: boolean; fuso: string }) {
  const horas = `${horaDeMinutos(trecho.inicio)}–${horaDeMinutos(trecho.fim)}`;
  if (trecho.tipo === 'agendamento') {
    return <BlocoAgendamento agendamento={trecho.agendamento} fuso={fuso} aoAbrir={aoAbrir} />;
  }
  if (trecho.tipo === 'ocupado') return <span className="trecho-texto">Ocupado {horas}</span>;
  if (trecho.tipo === 'indisponivel') {
    return (
      <span className="trecho-texto">
        {NOMES_DOS_INDISPONIVEIS[trecho.motivo]} {horas}
      </span>
    );
  }
  if (!podeAgendar || trecho.fim - trecho.inicio < MINIMO_PARA_AGENDAR) {
    return <span className="trecho-texto">Livre {horas}</span>;
  }
  return (
    <button
      type="button"
      className="trecho-livre"
      aria-label={`Livre ${horas}: novo agendamento com ${coluna.profissional.nome}`}
      onClick={() => aoCriar({ data: coluna.dia.data, profissionalId: coluna.profissional.id })}
    >
      Livre {horas}
    </button>
  );
}

/**
 * Colunas em ordem cronológica (lista semântica). Em tela larga, a posição e a altura seguem o
 * relógio; em tela estreita, viram listas simples (CSS).
 */
export function LinhaDoTempo({ colunas, fuso, hoje, filtro, ...acoes }: Propriedades) {
  const preparadas = colunas.map((coluna) => ({
    coluna,
    trechos: comRaias(trechosDoDia(coluna.dia, coluna.agendamentos, fuso, filtro)),
  }));
  const limites = limitesDaGrade(preparadas.flatMap(({ trechos }) => trechos));
  const horas: number[] = [];
  for (let minuto = limites.inicio; minuto < limites.fim; minuto += 60) horas.push(minuto);
  const estilo = (valores: Record<string, number>) => valores as CSSProperties;

  return (
    <div className="grade" style={estilo({ '--duracao-grade': limites.fim - limites.inicio })}>
      <div className="grade-eixo" aria-hidden="true">
        <div className="coluna-topo" />
        <div className="coluna-corpo">
          {horas.map((minuto) => (
            <span key={minuto} style={estilo({ '--inicio': minuto - limites.inicio })}>
              {horaDeMinutos(minuto)}
            </span>
          ))}
        </div>
      </div>
      {preparadas.map(({ coluna, trechos }) => (
        <section key={coluna.chave} className="coluna" aria-label={coluna.titulo}>
          <h2 className="coluna-topo">{coluna.titulo}</h2>
          {trechos.length === 0 ? (
            <p className="coluna-vazia">Sem jornada neste dia.</p>
          ) : (
            <ol className="coluna-corpo">
              {trechos.map((trecho) => (
                <li
                  key={
                    trecho.tipo === 'agendamento'
                      ? trecho.agendamento.id
                      : `${trecho.tipo}-${trecho.inicio}-${trecho.raia}`
                  }
                  className={`trecho trecho-${trecho.tipo}`}
                  style={estilo({
                    '--inicio': trecho.inicio - limites.inicio,
                    '--duracao': trecho.fim - trecho.inicio,
                    '--raia': trecho.raia,
                    '--raias': trecho.raias,
                  })}
                >
                  <Conteudo
                    trecho={trecho}
                    coluna={coluna}
                    podeAgendar={coluna.profissional.ativo && coluna.dia.data >= hoje}
                    fuso={fuso}
                    {...acoes}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </div>
  );
}
