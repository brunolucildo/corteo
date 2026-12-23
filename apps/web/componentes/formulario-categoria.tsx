'use client';

import type { CategoriaServico } from '@corteo/cliente-api';
import { useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';
import { useAvisoDeSaida } from './usar-aviso-de-saida';

interface Propriedades {
  barbeariaId: string;
  aoCriar: (categoria: CategoriaServico) => Promise<void>;
  aoProibir: () => Promise<void>;
}

export function FormularioCategoria({ barbeariaId, aoCriar, aoProibir }: Propriedades) {
  const formulario = useRef<HTMLFormElement>(null);
  const [nome, setNome] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroNome, setErroNome] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  useAvisoDeSaida(nome.trim() !== '');

  const focarNome = () => formulario.current?.querySelector('input')?.focus();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErroNome(undefined);
    setErroGeral(null);
    if (nome.trim() === '') {
      setErroNome('Informe o nome da categoria.');
      focarNome();
      return;
    }
    setEnviando(true);
    const resultado = await cliente.criarCategoria(barbeariaId, nome);
    setEnviando(false);
    if (resultado.ok) {
      setNome('');
      focarNome();
      await aoCriar(resultado.dados);
      return;
    }
    const { erro } = resultado;
    if (erro.tipo === 'nao_autenticado') return;
    const doCampo =
      erro.tipo === 'validacao' || erro.tipo === 'conflito'
        ? erro.erros.find((e) => e.campo === 'nome')?.mensagem
        : undefined;
    if (doCampo) {
      setErroNome(doCampo);
      focarNome();
    } else {
      setErroGeral(mensagemGeral(erro));
      if (erro.tipo === 'proibido') await aoProibir();
    }
  }

  return (
    <section className="cartao filtros" aria-labelledby="titulo-nova-categoria">
      <h2 id="titulo-nova-categoria">Nova categoria</h2>
      <form
        ref={formulario}
        method="post"
        className="formulario pilha"
        onSubmit={(e) => void enviar(e)}
        noValidate
      >
        <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
          {erroGeral}
        </div>
        <CampoTexto
          nome="nome-categoria"
          rotulo="Nome da categoria"
          type="text"
          autoComplete="off"
          maxLength={120}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          erro={erroNome}
          required
        />
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Criando…' : 'Criar categoria'}
        </button>
      </form>
    </section>
  );
}
