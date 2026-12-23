'use client';

import type { Profissional } from '@corteo/cliente-api';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';
import {
  alteracoesDoProfissional,
  nomeDoServico,
  SERVICOS_MAXIMOS,
  type OpcaoServico,
} from './dados-profissional';
import { CONFIRMAR_DESCARTE, useAvisoDeSaida } from './usar-aviso-de-saida';

const CAMPOS = ['nomeExibicao', 'servicoIds'] as const;
type Erros = Partial<Record<(typeof CAMPOS)[number], string>>;

interface Propriedades {
  barbeariaId: string;
  /** `null` para criar. */
  profissional: Profissional | null;
  opcoes: OpcaoServico[];
  aoProibir: () => Promise<void>;
  /** A API recusou os serviços (ex.: um deles foi desativado): recarrega as opções. */
  aoRecusarServicos: () => void;
}

export function FormularioProfissional({
  barbeariaId,
  profissional,
  opcoes,
  aoProibir,
  aoRecusarServicos,
}: Propriedades) {
  const roteador = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [iniciais] = useState(() => ({
    nome: profissional?.nomeExibicao ?? '',
    servicoIds: new Set(profissional?.servicos.map((servico) => servico.id)),
  }));
  const [nome, setNome] = useState(iniciais.nome);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(iniciais.servicoIds);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const sujo =
    !salvo &&
    (nome !== iniciais.nome ||
      marcados.size !== iniciais.servicoIds.size ||
      [...marcados].some((id) => !iniciais.servicoIds.has(id)));
  useAvisoDeSaida(sujo);

  function marcar(id: string, marcado: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (marcado) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  }

  function mostrarErros(novos: Erros) {
    setErros(novos);
    const primeiro = CAMPOS.find((campo) => novos[campo]);
    if (primeiro) {
      requestAnimationFrame(() => {
        formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      });
    }
  }

  function voltar(aviso?: 'criado' | 'alterado') {
    setSalvo(true);
    roteador.push(aviso ? `/area/profissionais?aviso=${aviso}` : '/area/profissionais');
  }

  function cancelar() {
    if (sujo && !window.confirm(CONFIRMAR_DESCARTE)) return;
    voltar();
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    const dados = {
      nomeExibicao: nome.trim(),
      // Só o que está na tela: uma opção que deixou de existir não é enviada.
      servicoIds: opcoes.filter((opcao) => marcados.has(opcao.id)).map((opcao) => opcao.id),
    };
    const novos: Erros = {};
    if (dados.nomeExibicao === '') novos.nomeExibicao = 'Informe o nome do profissional.';
    if (dados.servicoIds.length > SERVICOS_MAXIMOS) {
      novos.servicoIds = `Escolha até ${SERVICOS_MAXIMOS} serviços.`;
    }
    if (Object.keys(novos).length > 0) {
      mostrarErros(novos);
      return;
    }
    setErros({});

    const mudanca = profissional ? alteracoesDoProfissional(profissional, dados) : null;
    if (mudanca && Object.keys(mudanca).length === 0) {
      voltar();
      return;
    }
    setEnviando(true);
    const resultado =
      profissional && mudanca
        ? await cliente.alterarProfissional(barbeariaId, profissional.id, mudanca)
        : await cliente.criarProfissional(barbeariaId, dados);
    if (resultado.ok) {
      voltar(profissional ? 'alterado' : 'criado');
      return;
    }
    setEnviando(false);
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    const doServidor: Erros = {};
    if (erro.tipo === 'validacao') {
      for (const { campo, mensagem } of erro.erros) {
        const destino = CAMPOS.find((c) => c === campo);
        if (destino && !doServidor[destino]) doServidor[destino] = mensagem;
      }
    }
    if (doServidor.servicoIds) aoRecusarServicos();
    if (Object.keys(doServidor).length === 0) {
      setErroGeral(mensagemGeral(erro));
      if (erro.tipo === 'proibido') await aoProibir();
    }
    mostrarErros(doServidor);
  }

  return (
    <form
      ref={formulario}
      method="post"
      className="cartao formulario"
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      <CampoTexto
        nome="nomeExibicao"
        rotulo="Nome de exibição"
        type="text"
        autoComplete="off"
        maxLength={120}
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        erro={erros.nomeExibicao}
        required
      />
      <fieldset
        className="aceites"
        aria-describedby={erros.servicoIds ? 'servicoIds-erro' : undefined}
      >
        <legend>Serviços executados</legend>
        {opcoes.length === 0 ? (
          <>
            <p>Nenhum serviço disponível. Cadastre um serviço ativo para marcá-lo aqui.</p>
            <p>
              <Link
                href="/area/servicos"
                onClick={(e) => {
                  if (sujo && !window.confirm(CONFIRMAR_DESCARTE)) e.preventDefault();
                }}
              >
                Ir para Serviços
              </Link>
            </p>
          </>
        ) : (
          opcoes.map((opcao) => (
            <label key={opcao.id} className="aceite">
              <input
                type="checkbox"
                name="servicoIds"
                value={opcao.id}
                checked={marcados.has(opcao.id)}
                onChange={(e) => marcar(opcao.id, e.target.checked)}
                aria-invalid={erros.servicoIds ? true : undefined}
              />
              <span>{nomeDoServico(opcao)}</span>
            </label>
          ))
        )}
        {erros.servicoIds && (
          <p id="servicoIds-erro" className="erro-campo">
            {erros.servicoIds}
          </p>
        )}
      </fieldset>
      <div className="acoes">
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Salvando…' : profissional ? 'Salvar alterações' : 'Criar profissional'}
        </button>
        <button type="button" className="botao botao-secundario" onClick={cancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
