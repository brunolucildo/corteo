'use client';

import type { Servico } from '@corteo/cliente-api';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';
import {
  alteracoes,
  CAMPO_DA_API,
  CAMPOS,
  lerFormulario,
  valoresIniciais,
  type Campo,
  type Erros,
} from './dados-servico';
import { CONFIRMAR_DESCARTE, useAvisoDeSaida } from './usar-aviso-de-saida';

export interface OpcaoCategoria {
  id: string;
  rotulo: string;
}

interface Propriedades {
  barbeariaId: string;
  /** `null` para criar. */
  servico: Servico | null;
  categorias: OpcaoCategoria[];
  aoProibir: () => Promise<void>;
}

export function FormularioServico({ barbeariaId, servico, categorias, aoProibir }: Propriedades) {
  const roteador = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [iniciais] = useState(() => valoresIniciais(servico));
  const [valores, setValores] = useState(iniciais);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const sujo = !salvo && CAMPOS.some((campo) => valores[campo] !== iniciais[campo]);
  useAvisoDeSaida(sujo);

  const mudar = (campo: Campo) => (evento: { target: { value: string } }) => {
    const { value } = evento.target;
    setValores((atual) => ({ ...atual, [campo]: value }));
  };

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
    roteador.push(aviso ? `/area/servicos?aviso=${aviso}` : '/area/servicos');
  }

  function cancelar() {
    if (sujo && !window.confirm(CONFIRMAR_DESCARTE)) return;
    voltar();
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    const lido = lerFormulario(valores);
    if ('erros' in lido) {
      mostrarErros(lido.erros);
      return;
    }
    setErros({});

    const mudanca = servico ? alteracoes(servico, lido.dados) : null;
    if (mudanca && Object.keys(mudanca).length === 0) {
      voltar();
      return;
    }
    setEnviando(true);
    const resultado =
      servico && mudanca
        ? await cliente.alterarServico(barbeariaId, servico.id, mudanca)
        : await cliente.criarServico(barbeariaId, lido.dados);
    if (resultado.ok) {
      voltar(servico ? 'alterado' : 'criado');
      return;
    }
    setEnviando(false);
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    const doServidor: Erros = {};
    if (erro.tipo === 'validacao' || erro.tipo === 'conflito') {
      for (const { campo, mensagem } of erro.erros) {
        const destino = CAMPO_DA_API[campo];
        if (destino && !doServidor[destino]) doServidor[destino] = mensagem;
      }
    }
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
        nome="nome"
        rotulo="Nome"
        type="text"
        autoComplete="off"
        maxLength={120}
        value={valores.nome}
        onChange={mudar('nome')}
        erro={erros.nome}
        required
      />
      <div className="campo">
        <label htmlFor="descricao">Descrição (opcional)</label>
        <textarea
          id="descricao"
          name="descricao"
          rows={3}
          maxLength={500}
          autoComplete="off"
          value={valores.descricao}
          onChange={mudar('descricao')}
          aria-invalid={erros.descricao ? true : undefined}
          aria-describedby={erros.descricao ? 'descricao-erro' : undefined}
        />
        {erros.descricao && (
          <p id="descricao-erro" className="erro-campo">
            {erros.descricao}
          </p>
        )}
      </div>
      <div className="campo">
        <label htmlFor="categoriaId">Categoria</label>
        <select
          id="categoriaId"
          name="categoriaId"
          value={valores.categoriaId}
          onChange={mudar('categoriaId')}
          aria-invalid={erros.categoriaId ? true : undefined}
          aria-describedby={erros.categoriaId ? 'categoriaId-erro' : undefined}
          required
        >
          <option value="">Selecione uma categoria</option>
          {categorias.map((categoria) => (
            <option key={categoria.id} value={categoria.id}>
              {categoria.rotulo}
            </option>
          ))}
        </select>
        {erros.categoriaId && (
          <p id="categoriaId-erro" className="erro-campo">
            {erros.categoriaId}
          </p>
        )}
      </div>
      <CampoTexto
        nome="preco"
        rotulo="Preço (R$)"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        ajuda="Use vírgula para os centavos, como 45,00."
        value={valores.preco}
        onChange={mudar('preco')}
        erro={erros.preco}
        required
      />
      <CampoTexto
        nome="duracao"
        rotulo="Duração (minutos)"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={valores.duracao}
        onChange={mudar('duracao')}
        erro={erros.duracao}
        required
      />
      <CampoTexto
        nome="adicional"
        rotulo="Tempo adicional (minutos)"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        ajuda="Intervalo depois do atendimento. Use 0 se não houver."
        value={valores.adicional}
        onChange={mudar('adicional')}
        erro={erros.adicional}
        required
      />
      <CampoTexto
        nome="intervalo"
        rotulo="Intervalo dos horários de início (minutos)"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        ajuda="De quantos em quantos minutos os horários são oferecidos."
        value={valores.intervalo}
        onChange={mudar('intervalo')}
        erro={erros.intervalo}
        required
      />
      <div className="acoes">
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Salvando…' : servico ? 'Salvar alterações' : 'Criar serviço'}
        </button>
        <button type="button" className="botao botao-secundario" onClick={cancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
