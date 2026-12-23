'use client';

import type { AgendamentoDetalhado, Profissional, Servico } from '@corteo/cliente-api';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cliente } from '../../sessao/cliente';
import { Dialogo } from '../dialogo';
import { formatarReais } from '../dinheiro';
import { Carregando, ErroDeCarga } from '../estados-carga';
import { CONFIRMAR_DESCARTE } from '../usar-aviso-de-saida';
import { useCarga } from '../usar-carga';
import { CancelarAgendamento } from './cancelar-agendamento';
import { dataHora, local, nomeDoStatus } from './dados-agenda';
import { FormularioAgendamento } from './formulario-agendamento';

export interface MudancaAoVivo {
  agendamentoId: string;
  numero: number;
}

interface Propriedades {
  barbeariaId: string;
  id: string;
  fuso: string;
  hoje: string;
  profissionais: Profissional[];
  servicos: Servico[];
  mudanca: MudancaAoVivo | null;
  aoFechar: () => void;
  /** Algo foi gravado: a agenda é atualizada. */
  aoGravar: (aviso: string) => void;
  aoProibir: () => Promise<void>;
}

const EDITAVEIS = ['agendado', 'confirmado'];

function Ficha({ dados, fuso }: { dados: AgendamentoDetalhado; fuso: string }) {
  const linhas: [string, string][] = [
    ['Quando', `${dataHora(dados.inicio, fuso)} até ${local(dados.fim, fuso).hora}`],
    ['Status', nomeDoStatus(dados.status)],
    ['Profissional', dados.profissional.nome],
    [
      'Serviços',
      dados.itens.map((i) => `${i.nome} (${formatarReais(i.precoCentavos)})`).join(', '),
    ],
    ['Observações', dados.observacoes ?? 'Nenhuma'],
    ...(dados.status === 'cancelado'
      ? [
          ['Motivo do cancelamento', dados.motivoCancelamento ?? 'Não informado'] as [
            string,
            string,
          ],
        ]
      : []),
  ];
  return (
    <>
      <dl className="componentes detalhe-cliente">
        <div className="componente">
          <dt>Cliente</dt>
          <dd>
            {dados.cliente.id ? (
              <Link href={`/area/clientes/${dados.cliente.id}`}>{dados.cliente.nome}</Link>
            ) : (
              dados.cliente.nome
            )}
          </dd>
        </div>
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="componente">
            <dt>{rotulo}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
      <h3>Histórico de status</h3>
      <ul>
        {dados.historico.map((mudanca) => (
          <li key={`${mudanca.ocorridoEm}-${mudanca.statusNovo}`}>
            {nomeDoStatus(mudanca.statusNovo)} em {dataHora(mudanca.ocorridoEm, fuso)}
          </li>
        ))}
      </ul>
    </>
  );
}

export function DetalheAgendamento(propriedades: Propriedades) {
  const { barbeariaId, id, fuso, mudanca, aoFechar, aoGravar, aoProibir } = propriedades;
  const [modo, setModo] = useState<'ver' | 'editar' | 'cancelar'>('ver');
  const [sujo, setSujo] = useState(false);
  const [mudouFora, setMudouFora] = useState(false);
  const conteudo = useRef<HTMLDivElement>(null);
  const modoFocado = useRef(modo);

  // O controle que tinha o foco some com a troca de modo: leva o foco ao equivalente.
  useEffect(() => {
    if (modoFocado.current === modo) return;
    modoFocado.current = modo;
    const alvo =
      conteudo.current?.querySelector<HTMLElement>(
        modo === 'ver' ? '.acoes button' : 'form input, form textarea, form select',
      ) ?? conteudo.current?.closest('dialog')?.querySelector<HTMLElement>('button');
    alvo?.focus();
  }, [modo]);

  const buscar = useCallback(
    () => cliente.consultarAgendamento(barbeariaId, id),
    [barbeariaId, id],
  );
  const { carga, carregar, alterarDados } = useCarga(buscar, aoProibir, { preservar: true });

  // Evento ao vivo: a ficha atualiza sozinha; o formulário aberto só avisa e mantém o digitado.
  const visto = useRef(mudanca?.numero);
  const modoAtual = useRef(modo);
  modoAtual.current = modo;
  useEffect(() => {
    if (!mudanca || mudanca.numero === visto.current) return;
    visto.current = mudanca.numero;
    if (mudanca.agendamentoId !== id) return;
    if (modoAtual.current !== 'ver') setMudouFora(true);
    void carregar(true);
  }, [mudanca, id, carregar]);

  function voltar() {
    setModo('ver');
    setSujo(false);
    setMudouFora(false);
  }

  function gravado(novo: AgendamentoDetalhado, aviso: string) {
    alterarDados(() => novo);
    voltar();
    aoGravar(aviso);
  }

  const dados = carga.tipo === 'pronto' ? carga.dados : null;
  const editavel = dados !== null && EDITAVEIS.includes(dados.status);
  const titulo =
    modo === 'editar'
      ? 'Editar agendamento'
      : modo === 'cancelar'
        ? 'Cancelar agendamento'
        : 'Agendamento';

  return (
    <Dialogo titulo={titulo} sujo={sujo} aoFechar={aoFechar} retorno={`[data-agendamento="${id}"]`}>
      <div ref={conteudo}>
        {carga.tipo === 'carregando' && <Carregando texto="Carregando o agendamento…" />}
        {carga.tipo === 'erro' &&
          (carga.erro.tipo === 'nao_encontrado' ? (
            <p role="alert">Agendamento não encontrado.</p>
          ) : (
            <ErroDeCarga
              titulo="Não foi possível carregar o agendamento"
              aoRepetir={() => void carregar()}
            />
          ))}
        <div role="status" className={mudouFora ? 'aviso aviso-atencao' : 'aviso-vazio'}>
          {mudouFora && 'Este agendamento mudou enquanto você preenchia. Confira antes de salvar.'}
        </div>
        {dados && modo === 'ver' && (
          <>
            <Ficha dados={dados} fuso={fuso} />
            <div className="acoes">
              {editavel && new Date(dados.inicio) > new Date() && (
                <button type="button" className="botao" onClick={() => setModo('editar')}>
                  Editar
                </button>
              )}
              {editavel && (
                <button
                  type="button"
                  className="botao botao-secundario"
                  onClick={() => setModo('cancelar')}
                >
                  Cancelar agendamento
                </button>
              )}
            </div>
          </>
        )}
        {dados && modo === 'editar' && (
          <FormularioAgendamento
            barbeariaId={barbeariaId}
            fuso={fuso}
            hoje={propriedades.hoje}
            profissionais={propriedades.profissionais}
            servicos={propriedades.servicos}
            agendamento={dados}
            aoMudarSujo={setSujo}
            aoSalvar={(novo) => gravado(novo, 'Agendamento atualizado.')}
            aoVoltar={() => {
              if (!sujo || window.confirm(CONFIRMAR_DESCARTE)) voltar();
            }}
            aoProibir={aoProibir}
          />
        )}
        {dados && modo === 'cancelar' && (
          <CancelarAgendamento
            barbeariaId={barbeariaId}
            id={id}
            aoCancelado={(novo) => gravado(novo, 'Agendamento cancelado.')}
            aoVoltar={voltar}
            aoProibir={aoProibir}
          />
        )}
      </div>
    </Dialogo>
  );
}
