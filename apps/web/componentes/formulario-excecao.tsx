'use client';

import type { Resultado } from '@corteo/cliente-api';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { mensagemGeral } from '../sessao/mensagens';
import { CONFIRMAR_DESCARTE, useAvisoDeSaida } from './usar-aviso-de-saida';

export type Valores = Record<string, string>;

export interface CampoExcecao {
  nome: string;
  rotulo: string;
  tipo: 'date' | 'time' | 'text' | 'select';
  ajuda?: string;
  min?: string;
  max?: string;
  opcoes?: [string, string][];
  /** Sem função, o campo é sempre obrigatório. */
  obrigatorio?: (valores: Valores) => boolean;
}

interface Propriedades<T> {
  rotulo: string;
  botao: string;
  sucesso: string;
  campos: CampoExcecao[];
  /** Presente na edição: os valores salvos, nos formatos dos campos. */
  inicial?: Valores;
  /** Na criação: valores já preenchidos. */
  padrao?: Valores;
  /** Para quem fecha o formulário por fora (diálogo) saber se há o que descartar. */
  aoMudarSujo?: (sujo: boolean) => void;
  /** Na criação recebe todos os campos; na edição, só os alterados. */
  enviar: (valores: Valores) => Promise<Resultado<T>>;
  aoSalvar: (aviso: string, dados: T) => void;
  aoProibir: () => Promise<void>;
  /** Fecha a edição sem salvar. */
  aoCancelar?: () => void;
  /** Na edição: o registro já não existe. */
  aoSumir?: () => void;
}

/** Criação ou edição de uma exceção: erro por campo, foco no primeiro e aviso de saída. */
export function FormularioExcecao<T>(propriedades: Propriedades<T>) {
  const { rotulo, botao, sucesso, campos, inicial, enviar } = propriedades;
  const { aoSalvar, aoProibir, aoCancelar, aoSumir, padrao, aoMudarSujo } = propriedades;
  const editando = inicial !== undefined;
  const prefixo = useId();
  const formulario = useRef<HTMLFormElement>(null);
  const vazios = (): Valores =>
    Object.fromEntries(
      campos.map((campo) => [campo.nome, padrao?.[campo.nome] ?? campo.opcoes?.[0]?.[0] ?? '']),
    );
  const [base] = useState(() => inicial ?? vazios());
  const [valores, setValores] = useState(base);
  const [erros, setErros] = useState<Valores>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const sujo = campos.some(({ nome }) => valores[nome] !== base[nome]);
  useAvisoDeSaida(sujo);
  useEffect(() => aoMudarSujo?.(sujo), [sujo, aoMudarSujo]);

  // Ao abrir a edição, o foco vai para o primeiro campo.
  useEffect(() => {
    if (editando) formulario.current?.querySelector<HTMLElement>('select, input')?.focus();
  }, [editando]);

  function mostrarErros(novos: Valores) {
    setErros(novos);
    const primeiro = campos.find((campo) => novos[campo.nome]);
    if (primeiro) {
      requestAnimationFrame(() => {
        formulario.current?.querySelector<HTMLElement>(`[name="${primeiro.nome}"]`)?.focus();
      });
    }
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    const limpos = Object.fromEntries(
      Object.entries(valores).map(([nome, valor]) => [nome, valor.trim()]),
    );
    const dados = editando
      ? Object.fromEntries(Object.entries(limpos).filter(([nome, valor]) => valor !== base[nome]))
      : limpos;
    if (editando && Object.keys(dados).length === 0) {
      aoCancelar?.();
      return;
    }
    const novos: Valores = {};
    for (const campo of campos) {
      if ((campo.obrigatorio?.(limpos) ?? true) && !limpos[campo.nome]) {
        novos[campo.nome] = `Preencha o campo “${campo.rotulo}”.`;
      }
    }
    if (Object.keys(novos).length > 0) {
      mostrarErros(novos);
      return;
    }
    setErros({});
    setEnviando(true);
    const resultado = await enviar(dados);
    setEnviando(false);
    if (resultado.ok) {
      if (!editando) setValores(base);
      aoSalvar(sucesso, resultado.dados);
      return;
    }
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    if (erro.tipo === 'nao_encontrado' && aoSumir) {
      aoSumir();
      return;
    }
    const doServidor: Valores = {};
    if (erro.tipo === 'validacao' || erro.tipo === 'conflito') {
      for (const { campo, mensagem } of erro.erros) {
        if (campos.some((c) => c.nome === campo)) doServidor[campo] ??= mensagem;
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
      aria-label={rotulo}
      onSubmit={(e) => void aoEnviar(e)}
      noValidate
    >
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      {campos.map((campo) => {
        const id = `${prefixo}-${campo.nome}`;
        const erro = erros[campo.nome];
        const descricao = [campo.ajuda ? `${id}-ajuda` : null, erro ? `${id}-erro` : null]
          .filter(Boolean)
          .join(' ');
        const comum = {
          id,
          name: campo.nome,
          value: valores[campo.nome] ?? '',
          'aria-invalid': erro ? true : undefined,
          'aria-describedby': descricao || undefined,
          onChange: (e: { target: { value: string } }) => {
            const { value } = e.target;
            setValores((atual) => ({ ...atual, [campo.nome]: value }));
          },
        };
        return (
          <div key={campo.nome} className="campo">
            <label htmlFor={id}>{campo.rotulo}</label>
            {campo.ajuda && (
              <p id={`${id}-ajuda`} className="ajuda">
                {campo.ajuda}
              </p>
            )}
            {campo.tipo === 'select' ? (
              <select {...comum}>
                {campo.opcoes?.map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...comum}
                type={campo.tipo}
                autoComplete="off"
                min={campo.min}
                max={campo.max}
                maxLength={campo.tipo === 'text' ? 200 : undefined}
              />
            )}
            {erro && (
              <p id={`${id}-erro`} className="erro-campo">
                {erro}
              </p>
            )}
          </div>
        );
      })}
      <div className="acoes">
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Salvando…' : botao}
        </button>
        {aoCancelar && (
          <button
            type="button"
            className="botao botao-secundario"
            onClick={() => {
              if (!sujo || window.confirm(CONFIRMAR_DESCARTE)) aoCancelar();
            }}
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
