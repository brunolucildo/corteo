'use client';

import type { AgendamentoDetalhado, Profissional, Servico } from '@corteo/cliente-api';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { cliente } from '../../sessao/cliente';
import { useAvisoDeSaida } from '../usar-aviso-de-saida';
import { useCarga } from '../usar-carga';
import { BuscaCliente, type ClienteEscolhido } from './busca-cliente';
import {
  dataHora,
  errosDoAgendamento,
  horarioAoTrocarDeProfissional,
  horarioDescartado,
  local,
  mudancaDaEdicao,
  type ErrosDoFormulario,
  type Horario,
} from './dados-agenda';
import { EscolhaHorario } from './escolha-horario';

const QUALQUER = 'qualquer';
const ORDEM = [
  'clienteId',
  'servicoIds',
  'profissionalId',
  'data',
  'inicio',
  'observacoes',
] as const;

interface Propriedades {
  barbeariaId: string;
  fuso: string;
  hoje: string;
  profissionais: Profissional[];
  servicos: Servico[];
  /** Presente na edição: a cópia do que se viu ao abrir (o envio é a diferença contra ela). */
  agendamento?: AgendamentoDetalhado;
  inicial?: { data?: string; profissionalId?: string };
  aoMudarSujo: (sujo: boolean) => void;
  aoSalvar: (salvo: AgendamentoDetalhado) => void;
  aoVoltar: () => void;
  aoProibir: () => Promise<void>;
}

export function FormularioAgendamento(propriedades: Propriedades) {
  const { barbeariaId, fuso, hoje, profissionais, servicos, agendamento, inicial } = propriedades;
  const { aoMudarSujo, aoSalvar, aoVoltar, aoProibir } = propriedades;
  const formulario = useRef<HTMLFormElement>(null);
  const [base] = useState(() => ({
    snapshot: agendamento,
    servicoIds: agendamento?.itens.map((item) => item.servicoId) ?? [],
    profissionalId:
      agendamento?.profissional.id ??
      // Um filtro por profissional inativo não vira escolha.
      profissionais.find((p) => p.ativo && p.id === inicial?.profissionalId)?.id ??
      QUALQUER,
    data: agendamento ? local(agendamento.inicio, fuso).data : (inicial?.data ?? hoje),
    observacoes: agendamento?.observacoes ?? '',
  }));
  const [comprador, setComprador] = useState<ClienteEscolhido | null>(null);
  const [servicoIds, setServicoIds] = useState(base.servicoIds);
  const [profissionalId, setProfissionalId] = useState(base.profissionalId);
  const [dataInicial] = useState(base.data < hoje ? hoje : base.data);
  const [data, setData] = useState(dataInicial);
  // Na criação nada está escolhido; na edição, começa em "manter".
  const horarioInicial: Horario = agendamento ? '' : null;
  const [inicio, setInicio] = useState<Horario>(horarioInicial);
  const [observacoes, setObservacoes] = useState(base.observacoes);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [versao, setVersao] = useState(0);
  // A mesma chave repete o mesmo pedido (falha de rede); conteúdo novo, chave nova.
  const chave = useRef<{ conteudo: string; valor: string } | null>(null);
  const { snapshot } = base;

  const sujo =
    comprador !== null ||
    inicio !== horarioInicial ||
    data !== dataInicial ||
    observacoes !== base.observacoes ||
    profissionalId !== base.profissionalId ||
    servicoIds.length !== base.servicoIds.length ||
    servicoIds.some((id) => !base.servicoIds.includes(id));
  useAvisoDeSaida(sujo);
  useEffect(() => {
    aoMudarSujo(sujo);
    return () => aoMudarSujo(false);
  }, [sujo, aoMudarSujo]);

  // Na edição, quem está livre no horário (R8).
  const chaveDaLivre = `${inicio ?? ''}|${servicoIds.join(',')}|${versao}`;
  const buscarLivres = useCallback(async () => {
    const [novoInicio, ids] = chaveDaLivre.split('|');
    if (!snapshot || !ids) return { ok: true as const, dados: [] };
    const r = await cliente.consultarProfissionaisDisponiveis(barbeariaId, snapshot.id, {
      servicoIds: ids,
      ...(novoInicio ? { inicio: novoInicio } : {}),
    });
    // Recusa de regra (ex.: já começou): sem lista; o envio dirá o motivo.
    return r.ok || r.erro.tipo !== 'validacao' ? r : { ok: true as const, dados: [] };
  }, [barbeariaId, snapshot, chaveDaLivre]);
  const { carga: livres } = useCarga(buscarLivres, aoProibir);

  const itensCopiados = new Set(base.servicoIds);
  const opcoesDeServico = servicos.filter((s) => s.ativo || itensCopiados.has(s.id));
  const executa = (p: Profissional) =>
    servicoIds.every((id) => p.servicos.some((servico) => servico.id === id));

  function opcoesDeProfissional(): [string, string][] {
    if (!snapshot) {
      return [
        [QUALQUER, 'Qualquer profissional'],
        ...profissionais
          .filter((p) => p.ativo && (executa(p) || p.id === profissionalId))
          .map((p): [string, string] => [
            p.id,
            executa(p) ? p.nomeExibicao : `${p.nomeExibicao} (não executa os serviços)`,
          ]),
      ];
    }
    const disponiveis = livres.tipo === 'pronto' ? livres.dados : [];
    const atual = snapshot.profissional;
    const opcoes: [string, string][] = [[atual.id, `${atual.nome} (atual)`]];
    for (const p of disponiveis) if (p.id !== atual.id) opcoes.push([p.id, p.nome]);
    if (!opcoes.some(([id]) => id === profissionalId)) {
      const nome = profissionais.find((p) => p.id === profissionalId)?.nomeExibicao;
      // Enquanto a lista carrega, ainda não se sabe.
      const situacao = livres.tipo === 'pronto' ? ' (não disponível)' : '';
      opcoes.push([profissionalId, `${nome ?? 'Profissional'}${situacao}`]);
    }
    return opcoes;
  }

  function mostrarErros(novos: ErrosDoFormulario) {
    setErros(novos);
    const primeiro = ORDEM.find((campo) => novos[campo]);
    if (primeiro) {
      requestAnimationFrame(() => {
        formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      });
    }
  }

  function marcar(id: string, marcado: boolean) {
    setServicoIds((atual) => (marcado ? [...atual, id] : atual.filter((s) => s !== id)));
    setInicio(horarioDescartado);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    const faltas: ErrosDoFormulario = {};
    if (!snapshot && !comprador) faltas.clienteId = 'Escolha o cliente.';
    if (servicoIds.length === 0) faltas.servicoIds = 'Escolha ao menos um serviço.';
    if (inicio === null) faltas.inicio = 'Escolha um horário.';
    if (inicio === null || Object.keys(faltas).length > 0) {
      mostrarErros(faltas);
      return;
    }
    setErros({});

    let resultado;
    if (snapshot) {
      const mudanca = mudancaDaEdicao(snapshot, {
        servicoIds,
        profissionalId,
        inicio: inicio || null,
        observacoes,
      });
      if (Object.keys(mudanca).length === 0) {
        aoVoltar();
        return;
      }
      setEnviando(true);
      resultado = await cliente.editarAgendamento(barbeariaId, snapshot.id, mudanca);
    } else {
      const dados = {
        clienteId: comprador!.id,
        profissionalId,
        servicoIds,
        inicio,
        observacoes: observacoes.trim() || null,
      };
      const conteudo = JSON.stringify(dados);
      if (chave.current?.conteudo !== conteudo) {
        chave.current = { conteudo, valor: crypto.randomUUID() };
      }
      setEnviando(true);
      resultado = await cliente.criarAgendamento(barbeariaId, dados, chave.current.valor);
    }
    setEnviando(false);
    if (resultado.ok) {
      aoMudarSujo(false);
      aoSalvar(resultado.dados);
      return;
    }
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    const { campos, geral } = errosDoAgendamento(erro);
    setErroGeral(geral);
    mostrarErros(campos);
    // O horário pode ter sido ocupado: lista nova, resto do formulário como estava.
    if (erro.tipo === 'conflito' || erro.tipo === 'validacao') {
      setInicio(horarioDescartado);
      setVersao((atual) => atual + 1);
    }
    if (erro.tipo === 'proibido') await aoProibir();
  }

  return (
    <form
      ref={formulario}
      method="post"
      className="formulario pilha"
      aria-label={snapshot ? 'Editar agendamento' : 'Novo agendamento'}
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      {snapshot ? (
        <p>
          Cliente: <strong>{snapshot.cliente.nome}</strong>
        </p>
      ) : (
        <BuscaCliente
          barbeariaId={barbeariaId}
          escolhido={comprador}
          erro={erros.clienteId}
          aoEscolher={setComprador}
        />
      )}
      <fieldset
        className="aceites"
        aria-describedby={erros.servicoIds ? 'servicoIds-erro' : undefined}
      >
        <legend>Serviços</legend>
        {opcoesDeServico.length === 0 && <p>Nenhum serviço ativo cadastrado.</p>}
        {opcoesDeServico.map((servico) => (
          <label key={servico.id} className="aceite">
            <input
              type="checkbox"
              name="servicoIds"
              checked={servicoIds.includes(servico.id)}
              onChange={(e) => marcar(servico.id, e.target.checked)}
              aria-invalid={erros.servicoIds ? true : undefined}
            />
            <span>{servico.ativo ? servico.nome : `${servico.nome} (inativo)`}</span>
          </label>
        ))}
        {erros.servicoIds && (
          <p id="servicoIds-erro" className="erro-campo">
            {erros.servicoIds}
          </p>
        )}
      </fieldset>
      <div className="campo">
        <label htmlFor="agendamento-profissional">Profissional</label>
        <select
          id="agendamento-profissional"
          name="profissionalId"
          value={profissionalId}
          aria-invalid={erros.profissionalId ? true : undefined}
          aria-describedby={erros.profissionalId ? 'profissionalId-erro' : undefined}
          onChange={(e) => {
            const novo = e.target.value;
            setProfissionalId(novo);
            const lista = snapshot && livres.tipo === 'pronto' ? livres.dados.map((p) => p.id) : [];
            setInicio((atual) => horarioAoTrocarDeProfissional(atual, novo, lista));
          }}
        >
          {opcoesDeProfissional().map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
        {erros.profissionalId && (
          <p id="profissionalId-erro" className="erro-campo">
            {erros.profissionalId}
          </p>
        )}
      </div>
      <div className="campo">
        <label htmlFor="agendamento-data">Data</label>
        <input
          id="agendamento-data"
          name="data"
          type="date"
          min={hoje}
          value={data}
          aria-invalid={erros.data ? true : undefined}
          aria-describedby={erros.data ? 'data-erro' : undefined}
          onChange={(e) => {
            setData(e.target.value);
            setInicio(null);
          }}
        />
        {erros.data && (
          <p id="data-erro" className="erro-campo">
            {erros.data}
          </p>
        )}
      </div>
      <EscolhaHorario
        barbeariaId={barbeariaId}
        data={data >= hoje ? data : ''}
        servicoIds={servicoIds}
        profissionalId={profissionalId}
        {...(snapshot
          ? {
              desconsiderar: snapshot.id,
              manter: `Manter horário atual (${dataHora(snapshot.inicio, fuso)})`,
            }
          : {})}
        valor={inicio}
        versao={versao}
        erro={erros.inicio}
        aoEscolher={setInicio}
        aoMudarData={(nova) => {
          setData(nova);
          setInicio(null);
        }}
        aoProibir={aoProibir}
      />
      <div className="campo">
        <label htmlFor="agendamento-observacoes">Observações (opcional)</label>
        <p id="observacoes-ajuda" className="ajuda">
          Não informe dados de saúde.
        </p>
        <textarea
          id="agendamento-observacoes"
          name="observacoes"
          rows={3}
          maxLength={300}
          value={observacoes}
          aria-invalid={erros.observacoes ? true : undefined}
          aria-describedby={
            erros.observacoes ? 'observacoes-ajuda observacoes-erro' : 'observacoes-ajuda'
          }
          onChange={(e) => setObservacoes(e.target.value)}
        />
        {erros.observacoes && (
          <p id="observacoes-erro" className="erro-campo">
            {erros.observacoes}
          </p>
        )}
      </div>
      <div className="acoes">
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Salvando…' : snapshot ? 'Salvar alterações' : 'Criar agendamento'}
        </button>
        <button type="button" className="botao botao-secundario" onClick={aoVoltar}>
          Voltar
        </button>
      </div>
    </form>
  );
}
