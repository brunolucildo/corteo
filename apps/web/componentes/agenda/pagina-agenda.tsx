'use client';

import type {
  AgendamentoDetalhado,
  AgendamentoNoAviso,
  EventoTempoReal,
  Vinculo,
} from '@corteo/cliente-api';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { cliente } from '../../sessao/cliente';
import { AoVivo } from '../ao-vivo';
import { AvisoAfetados } from '../aviso-afetados';
import { lerTodasAsPaginas } from '../dados-profissional';
import { Dialogo } from '../dialogo';
import { Carregando, ErroDeCarga } from '../estados-carga';
import { GuardaAdministrador, useRevalidarVinculo } from '../guarda-administrador';
import { CONFIRMAR_DESCARTE } from '../usar-aviso-de-saida';
import { useCarga } from '../usar-carga';
import { useTodosServicos } from '../usar-servicos';
import { AgendaDoDia } from './agenda-dia';
import { AgendaDoMes } from './agenda-mes';
import { AgendaDaSemana } from './agenda-semana';
import { BarraAgenda } from './barra-agenda';
import { BloquearPeriodo } from './bloquear-periodo';
import {
  classificar,
  dataHora,
  lerEstadoDaUrl,
  local,
  profissionalDoBloqueio,
  urlDaAgenda,
  type EstadoDaUrl,
} from './dados-agenda';
import { DetalheAgendamento, type MudancaAoVivo } from './detalhe-agendamento';
import { FormularioAgendamento } from './formulario-agendamento';
import { useAgenda } from './usar-agenda';

type Janela =
  | { tipo: 'criar'; inicial: { data?: string; profissionalId?: string } }
  | { tipo: 'bloquear' }
  | null;

function Conteudo({ barbearia }: { barbearia: Vinculo }) {
  const { barbeariaId } = barbearia;
  const revalidar = useRevalidarVinculo(barbeariaId);
  const roteador = useRouter();
  const parametros = useSearchParams();
  const estado = lerEstadoDaUrl(parametros);
  // Para onde a URL está indo: `replace` demora, e uma segunda mudança não pode desfazer a primeira.
  const destino = useRef(estado);
  const urlVista = useRef(parametros.toString());
  if (urlVista.current !== parametros.toString()) {
    urlVista.current = parametros.toString();
    destino.current = estado;
  }
  const [janela, setJanela] = useState<Janela>(null);
  const [sujo, setSujo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [afetados, setAfetados] = useState<AgendamentoNoAviso[]>([]);
  const [mudanca, setMudanca] = useState<MudancaAoVivo | null>(null);

  const buscarProfissionais = useCallback(
    () =>
      lerTodasAsPaginas((pagina) =>
        cliente.listarProfissionais(barbeariaId, { estado: 'todos', pagina, tamanho: 100 }),
      ),
    [barbeariaId],
  );
  const profissionais = useCarga(buscarProfissionais, revalidar);
  const servicos = useTodosServicos(barbeariaId, 'todos', revalidar);
  const { carga, carregar, atualizar, desatualizada, aoEvento } = useAgenda(
    barbeariaId,
    estado,
    revalidar,
  );

  // Fuso e "hoje" sobrevivem às recargas, para os diálogos não fecharem no meio.
  const referencia = useRef<{ fuso: string; hoje: string } | null>(null);
  const dados = carga.tipo === 'pronto' ? carga.dados : null;
  if (dados) {
    const { fuso, hoje } = dados.tipo === 'mes' ? dados.contagem : dados.agenda;
    referencia.current = { fuso, hoje };
  }
  const contexto = referencia.current;
  const data = estado.data ?? contexto?.hoje ?? null;

  const receber = useCallback(
    (evento: EventoTempoReal) => {
      if ('agendamentoId' in evento) {
        setMudanca((anterior) => ({
          agendamentoId: evento.agendamentoId,
          numero: (anterior?.numero ?? 0) + 1,
        }));
      }
      aoEvento(evento);
    },
    [aoEvento],
  );

  function navegar(mudar: (atual: EstadoDaUrl) => Partial<EstadoDaUrl>) {
    const atual = destino.current;
    destino.current = { ...atual, agendamento: null, ...mudar(atual) };
    roteador.replace(urlDaAgenda(destino.current), { scroll: false });
  }
  function ir(mudar: (atual: EstadoDaUrl) => Partial<EstadoDaUrl>) {
    setAviso(null);
    setAfetados([]);
    navegar(mudar);
  }
  const abrir = (id: string) => navegar(() => ({ agendamento: id }));
  const fecharDetalhe = () => navegar(() => ({}));
  const criar = (inicial: { data?: string; profissionalId?: string } = {}) => {
    setAviso(null);
    setAfetados([]);
    setJanela({
      tipo: 'criar',
      inicial: {
        ...(data === null ? {} : { data }),
        ...(estado.profissionalId ? { profissionalId: estado.profissionalId } : {}),
        ...inicial,
      },
    });
  };

  function criado(novo: AgendamentoDetalhado) {
    const fuso = referencia.current!.fuso;
    setJanela(null);
    setAviso(`Agendamento criado: ${dataHora(novo.inicio, fuso)} com ${novo.profissional.nome}.`);
    const dia = local(novo.inicio, fuso).data;
    // Vai para o dia criado (na semana que já o contém, fica nela).
    const agenda = dados?.tipo === 'agenda' ? dados.agenda : null;
    if (agenda && dia >= agenda.de && dia <= agenda.ate) void atualizar();
    else navegar(() => ({ data: dia }));
  }

  if (profissionais.carga.tipo === 'erro' || servicos.carga.tipo === 'erro') {
    return (
      <ErroDeCarga
        titulo="Não foi possível carregar a agenda"
        aoRepetir={() => {
          void profissionais.carregar();
          void servicos.carregar();
          void carregar();
        }}
      />
    );
  }
  if (profissionais.carga.tipo === 'carregando' || servicos.carga.tipo === 'carregando') {
    return <Carregando texto="Carregando a agenda…" />;
  }
  const listas = { profissionais: profissionais.carga.dados, servicos: servicos.carga.dados };
  const filtro = { servicoId: estado.servicoId, status: estado.status };
  const acoesDaGrade = { aoAbrir: abrir, aoCriar: criar };
  const agenda = dados?.tipo === 'agenda' ? dados.agenda : null;
  const semAgendamentos =
    agenda !== null && !agenda.agendamentos.some((a) => classificar(a, filtro) === 'agendamento');

  return (
    <>
      <p className="introducao">
        Agenda de {barbearia.barbeariaNome}
        {contexto ? ` · horários no fuso ${contexto.fuso}` : ''}
      </p>
      <BarraAgenda
        estado={estado}
        data={data}
        {...listas}
        ir={ir}
        aoCriar={() => criar()}
        aoBloquear={() => setJanela({ tipo: 'bloquear' })}
      />
      <div className="ao-vivo-agenda">
        <AoVivo barbeariaId={barbeariaId} aoEvento={receber} />
        <button type="button" className="botao botao-secundario" onClick={() => void atualizar()}>
          Atualizar
        </button>
      </div>
      <div role="status" aria-live="polite" className={aviso ? 'aviso' : 'aviso-vazio'}>
        {aviso}
      </div>
      <AvisoAfetados itens={afetados} />
      {desatualizada && (
        <p role="alert" className="aviso aviso-atencao">
          Não foi possível atualizar. O que está na tela pode estar desatualizado.
        </p>
      )}
      {carga.tipo === 'carregando' && <Carregando texto="Carregando a agenda…" />}
      {carga.tipo === 'erro' && (
        <ErroDeCarga
          titulo="Não foi possível carregar a agenda"
          aoRepetir={() => void carregar()}
        />
      )}
      {agenda && semAgendamentos && (
        <div className="cartao vazio-agenda">
          <p>Nenhum agendamento {estado.visao === 'semana' ? 'nesta semana' : 'neste dia'}.</p>
          <button type="button" className="botao botao-secundario" onClick={() => criar()}>
            Novo agendamento
          </button>
        </div>
      )}
      {agenda && estado.visao === 'dia' && (
        <AgendaDoDia agenda={agenda} filtro={filtro} {...acoesDaGrade} />
      )}
      {agenda && estado.visao === 'semana' && (
        <AgendaDaSemana
          agenda={agenda}
          filtro={filtro}
          profissionalId={estado.profissionalId}
          {...acoesDaGrade}
        />
      )}
      {dados?.tipo === 'mes' && estado.visao === 'mes' && (
        <AgendaDoMes
          contagem={dados.contagem}
          aoAbrirDia={(dia) => ir(() => ({ visao: 'dia', data: dia }))}
        />
      )}

      {janela?.tipo === 'criar' && contexto && (
        <Dialogo titulo="Novo agendamento" sujo={sujo} aoFechar={() => setJanela(null)}>
          <FormularioAgendamento
            barbeariaId={barbeariaId}
            {...contexto}
            {...listas}
            inicial={janela.inicial}
            aoMudarSujo={setSujo}
            aoSalvar={criado}
            aoVoltar={() => {
              if (!sujo || window.confirm(CONFIRMAR_DESCARTE)) setJanela(null);
            }}
            aoProibir={revalidar}
          />
        </Dialogo>
      )}
      {janela?.tipo === 'bloquear' && data !== null && (
        <BloquearPeriodo
          barbeariaId={barbeariaId}
          profissionais={listas.profissionais}
          padrao={{
            data,
            profissionalId: profissionalDoBloqueio(listas.profissionais, estado.profissionalId),
          }}
          aoFechar={() => setJanela(null)}
          aoBloquear={(mensagem, novos) => {
            setJanela(null);
            setAviso(mensagem);
            setAfetados(novos);
            void atualizar();
          }}
          aoProibir={revalidar}
        />
      )}
      {estado.agendamento && contexto && (
        <DetalheAgendamento
          key={estado.agendamento}
          barbeariaId={barbeariaId}
          id={estado.agendamento}
          {...contexto}
          {...listas}
          mudanca={mudanca}
          aoFechar={fecharDetalhe}
          aoGravar={(mensagem) => {
            setAviso(mensagem);
            void atualizar();
          }}
          aoProibir={revalidar}
        />
      )}
    </>
  );
}

export function PaginaAgenda() {
  return (
    <GuardaAdministrador titulo="Agenda" recurso="a agenda" largo>
      {(barbearia) => <Conteudo barbearia={barbearia} />}
    </GuardaAdministrador>
  );
}
