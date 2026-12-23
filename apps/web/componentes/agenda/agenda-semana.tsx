import type { Agenda } from '@corteo/cliente-api';
import { formatarData, NOMES_DOS_DIAS, somarDias } from '../horarios';
import { BlocoAgendamento } from './bloco-agendamento';
import { classificar, local, NOMES_DOS_INDISPONIVEIS, type Filtro } from './dados-agenda';
import { LinhaDoTempo, type AcoesDaGrade } from './linha-do-tempo';

const tituloDoDia = (data: string): string =>
  `${NOMES_DOS_DIAS[new Date(`${data}T00:00:00Z`).getUTCDay()]}, ${formatarData(data).slice(0, 5)}`;

interface Propriedades extends AcoesDaGrade {
  agenda: Agenda;
  filtro: Filtro;
  /** Com um profissional, a semana mostra a linha do tempo dele; sem, a lista de cada dia. */
  profissionalId: string;
}

export function AgendaDaSemana({ agenda, filtro, profissionalId, ...acoes }: Propriedades) {
  const { fuso, hoje, de, agendamentos, profissionais } = agenda;
  const datas = Array.from({ length: 7 }, (_, indice) => somarDias(de, indice));
  const escolhido = profissionais.find((p) => p.id === profissionalId);

  if (escolhido) {
    const colunas = escolhido.dias.map((dia) => ({
      chave: dia.data,
      titulo: tituloDoDia(dia.data),
      profissional: escolhido,
      dia,
      agendamentos,
    }));
    return <LinhaDoTempo colunas={colunas} fuso={fuso} hoje={hoje} filtro={filtro} {...acoes} />;
  }

  return (
    <>
      <p className="ajuda">Escolha um profissional para ver também os horários livres.</p>
      <div className="semana-geral">
        {datas.map((data) => {
          const marcados = agendamentos.flatMap((agendamento) => {
            const tipo = classificar(agendamento, filtro);
            if (tipo === null || local(agendamento.inicio, fuso).data !== data) return [];
            const hora = local(agendamento.inicio, fuso).hora;
            return [{ chave: agendamento.id, hora, tipo, agendamento }];
          });
          const fora = profissionais.flatMap((profissional) =>
            (profissional.dias.find((dia) => dia.data === data)?.indisponiveis ?? [])
              .filter((i) => i.tipo !== 'intervalo')
              .map((i) => ({
                ...i,
                nome: profissional.nome,
                chave: `${profissional.id}-${i.tipo}`,
              })),
          );
          const titulo = tituloDoDia(data);
          return (
            <section key={data} className="coluna" aria-label={titulo}>
              <h2 className="coluna-topo">{titulo}</h2>
              {marcados.length === 0 && fora.length === 0 && (
                <p className="coluna-vazia">Sem agendamentos.</p>
              )}
              <ol>
                {fora.map((i) => (
                  <li key={`${i.chave}-${i.inicio}`} className="trecho-indisponivel">
                    <span className="trecho-texto">
                      {NOMES_DOS_INDISPONIVEIS[i.tipo]} {i.inicio}–{i.fim} · {i.nome}
                    </span>
                  </li>
                ))}
                {marcados.map(({ chave, hora, tipo, agendamento }) => (
                  <li key={chave} className={`trecho-${tipo}`}>
                    {tipo === 'agendamento' ? (
                      <BlocoAgendamento
                        agendamento={agendamento}
                        fuso={fuso}
                        comProfissional
                        aoAbrir={acoes.aoAbrir}
                      />
                    ) : (
                      <span className="trecho-texto">
                        Ocupado {hora}–{local(agendamento.fim, fuso).hora} ·{' '}
                        {agendamento.profissional.nome}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    </>
  );
}
