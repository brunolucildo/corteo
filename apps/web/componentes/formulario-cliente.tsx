'use client';

import type { ClienteDetalhado } from '@corteo/cliente-api';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { cliente as api } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';
import {
  alteracoesDoCliente,
  CAMPOS,
  dadosDoFormulario,
  ehCampo,
  validarFormulario,
  valoresIniciais,
  type Campo,
  type Erros,
} from './dados-cliente';
import { CONFIRMAR_DESCARTE, useAvisoDeSaida } from './usar-aviso-de-saida';

interface Propriedades {
  barbeariaId: string;
  /** `null` para criar. */
  existente: ClienteDetalhado | null;
  aoProibir: () => Promise<void>;
}

export function FormularioCliente({ barbeariaId, existente, aoProibir }: Propriedades) {
  const roteador = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [iniciais] = useState(() => valoresIniciais(existente));
  const [valores, setValores] = useState(iniciais);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const sujo = !salvo && CAMPOS.some((campo) => valores[campo] !== iniciais[campo]);
  useAvisoDeSaida(sujo);
  const origem = existente ? `/area/clientes/${existente.id}` : '/area/clientes';

  const mudar = (campo: Campo) => (evento: { target: { value: string } }) => {
    const { value } = evento.target;
    setValores((atual) => ({ ...atual, [campo]: value }));
  };

  const controle = (campo: Campo) =>
    formulario.current?.querySelector<HTMLInputElement>(`[name="${campo}"]`);

  function mostrarErros(novos: Erros) {
    setErros(novos);
    const primeiro = CAMPOS.find((campo) => novos[campo]);
    if (primeiro) requestAnimationFrame(() => controle(primeiro)?.focus());
  }

  function voltar(destino: string) {
    setSalvo(true);
    roteador.push(destino);
  }

  function cancelar() {
    if (sujo && !window.confirm(CONFIRMAR_DESCARTE)) return;
    voltar(origem);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    const locais = validarFormulario(valores);
    // Data pela metade chega como vazia e apagaria o valor gravado.
    if (controle('dataNascimento')?.validity.badInput) {
      locais.dataNascimento = 'Complete a data (dia, mês e ano) ou apague o campo.';
    }
    if (Object.keys(locais).length > 0) {
      mostrarErros(locais);
      return;
    }
    setErros({});

    const mudanca = existente ? alteracoesDoCliente(iniciais, valores) : null;
    if (mudanca && Object.keys(mudanca).length === 0) {
      voltar(origem);
      return;
    }
    setEnviando(true);
    const resultado =
      existente && mudanca
        ? await api.alterarCliente(barbeariaId, existente.id, mudanca)
        : await api.criarCliente(barbeariaId, dadosDoFormulario(valores));
    if (resultado.ok) {
      voltar(existente ? `${origem}?aviso=alterado` : `${origem}?aviso=criado`);
      return;
    }
    setEnviando(false);
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    const doServidor: Erros = {};
    if (erro.tipo === 'validacao' || erro.tipo === 'conflito') {
      for (const { campo, mensagem } of erro.erros) {
        if (ehCampo(campo) && !doServidor[campo]) doServidor[campo] = mensagem;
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
      <CampoTexto
        nome="telefone"
        rotulo="Telefone (opcional)"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        maxLength={30}
        ajuda="Com DDD, ou com + e o código do país."
        value={valores.telefone}
        onChange={mudar('telefone')}
        erro={erros.telefone}
      />
      <CampoTexto
        nome="email"
        rotulo="E-mail (opcional)"
        type="email"
        autoComplete="off"
        spellCheck={false}
        maxLength={254}
        value={valores.email}
        onChange={mudar('email')}
        erro={erros.email}
      />
      <CampoTexto
        nome="cpf"
        rotulo="CPF (opcional)"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        maxLength={14}
        value={valores.cpf}
        onChange={mudar('cpf')}
        erro={erros.cpf}
      />
      <CampoTexto
        nome="dataNascimento"
        rotulo="Data de nascimento (opcional)"
        type="date"
        autoComplete="off"
        min="1900-01-01"
        value={valores.dataNascimento}
        onChange={mudar('dataNascimento')}
        erro={erros.dataNascimento}
      />
      <div className="acoes">
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Salvando…' : existente ? 'Salvar alterações' : 'Criar cliente'}
        </button>
        <button type="button" className="botao botao-secundario" onClick={cancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
