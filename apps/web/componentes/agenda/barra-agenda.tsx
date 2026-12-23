import type { Profissional, Servico } from '@corteo/cliente-api';
import { formatarData, formatarDataComDia, somarDias } from '../horarios';
import {
  mudarPeriodo,
  nomeDoMes,
  NOMES_DOS_STATUS,
  type EstadoDaUrl,
  type Status,
  type Visao,
} from './dados-agenda';

const VISOES: [Visao, string][] = [
  ['dia', 'Dia'],
  ['semana', 'Semana'],
  ['mes', 'Mês'],
];

interface Propriedades {
  estado: EstadoDaUrl;
  /** Dia de referência já resolvido (o da URL ou hoje, segundo a API). */
  data: string | null;
  profissionais: Profissional[];
  servicos: Servico[];
  /** A mudança parte do estado mais novo, mesmo que a URL ainda não o mostre. */
  ir: (mudar: (atual: EstadoDaUrl) => Partial<EstadoDaUrl>) => void;
  aoCriar: () => void;
  aoBloquear: () => void;
}

function periodo(visao: Visao, data: string): string {
  if (visao === 'mes') return nomeDoMes(data.slice(0, 7));
  if (visao === 'dia') return formatarDataComDia(data);
  const inicio = somarDias(data, -new Date(`${data}T00:00:00Z`).getUTCDay());
  return `${formatarData(inicio)} a ${formatarData(somarDias(inicio, 6))}`;
}

export function BarraAgenda(propriedades: Propriedades) {
  const { estado, data, profissionais, servicos, ir, aoCriar, aoBloquear } = propriedades;
  const { visao } = estado;
  const passo = (sentido: 1 | -1) =>
    data !== null &&
    ir((atual) => ({ data: mudarPeriodo(atual.data ?? data, atual.visao, sentido) }));
  const unidade = { dia: 'Dia', semana: 'Semana', mes: 'Mês' }[visao];
  const feminino = visao === 'semana';

  return (
    <div className="barra-agenda">
      <div className="acoes">
        <button type="button" className="botao" onClick={aoCriar}>
          Novo agendamento
        </button>
        <button type="button" className="botao botao-secundario" onClick={aoBloquear}>
          Bloquear período
        </button>
      </div>
      <div className="acoes" role="group" aria-label="Visão">
        {VISOES.map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            className="botao botao-secundario"
            aria-pressed={visao === valor}
            onClick={() => ir(() => ({ visao: valor }))}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="acoes" role="group" aria-label="Período">
        <button type="button" className="botao botao-secundario" onClick={() => passo(-1)}>
          {unidade} anterior
        </button>
        <button type="button" className="botao botao-secundario" onClick={() => passo(1)}>
          {feminino ? 'Próxima' : 'Próximo'} {unidade.toLowerCase()}
        </button>
        <button
          type="button"
          className="botao botao-secundario"
          onClick={() => ir(() => ({ data: null }))}
        >
          Hoje
        </button>
      </div>
      <p className="periodo" aria-live="polite">
        {data === null ? '' : periodo(visao, data)}
      </p>
      <div className="filtros-agenda" role="group" aria-label="Filtros">
        <div className="campo">
          <label htmlFor="agenda-profissional">Profissional</label>
          <select
            id="agenda-profissional"
            value={estado.profissionalId}
            onChange={(e) => {
              const profissionalId = e.target.value;
              ir(() => ({ profissionalId }));
            }}
          >
            <option value="">Todos</option>
            {profissionais.map((p) => (
              <option key={p.id} value={p.id}>
                {p.ativo ? p.nomeExibicao : `${p.nomeExibicao} (inativo)`}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="agenda-servico">Serviço</label>
          <select
            id="agenda-servico"
            value={estado.servicoId}
            onChange={(e) => {
              const servicoId = e.target.value;
              ir(() => ({ servicoId }));
            }}
          >
            <option value="">Todos</option>
            {servicos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.ativo ? s.nome : `${s.nome} (inativo)`}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="agenda-status">Status</label>
          <select
            id="agenda-status"
            value={estado.status}
            onChange={(e) => {
              const status = e.target.value as Status | '';
              ir(() => ({ status }));
            }}
          >
            <option value="">Todos, menos cancelados</option>
            {Object.entries(NOMES_DOS_STATUS).map(([valor, nome]) => (
              <option key={valor} value={valor}>
                {nome}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
