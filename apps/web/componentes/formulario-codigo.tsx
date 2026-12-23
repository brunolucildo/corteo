'use client';

import type { ErroApi, Vinculo } from '@corteo/cliente-api';
import { useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { CampoTexto } from './campo-texto';

const CODIGO_AUSENTE = 'Informe o código da barbearia.';
const CODIGO_NAO_ENCONTRADO = 'Barbearia não encontrada. Confira o código.';
const VINCULO_JA_EXISTE =
  'Esta conta já tem vínculo com esta barbearia. Se não consegue acessar, fale com o administrador.';

interface Propriedades {
  titulo: string;
  aoEntrar: (vinculo: Vinculo) => void;
}

export function FormularioCodigo({ titulo, aoEntrar }: Propriedades) {
  const { incluir, recarregar } = useBarbearia();
  const formulario = useRef<HTMLFormElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroCampo, setErroCampo] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  function focarCampo() {
    formulario.current?.querySelector('input')?.focus();
  }

  function mostrarErro(erro: ErroApi) {
    if (erro.tipo === 'validacao' || erro.tipo === 'nao_encontrado') {
      setErroCampo(erro.tipo === 'validacao' ? CODIGO_AUSENTE : CODIGO_NAO_ENCONTRADO);
      focarCampo();
    } else if (erro.tipo === 'conflito') {
      setErroGeral(VINCULO_JA_EXISTE);
      void recarregar(); // A lista local pode estar desatualizada.
    } else if (erro.tipo !== 'nao_autenticado') {
      setErroGeral(mensagemGeral(erro));
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const elemento = evento.currentTarget;
    const codigo = String(new FormData(elemento).get('codigo') ?? '').trim();
    setErroCampo(undefined);
    setErroGeral(null);
    if (codigo === '') {
      setErroCampo(CODIGO_AUSENTE);
      focarCampo();
      return;
    }
    setEnviando(true);
    const resultado = await cliente.entrarPorCodigo(codigo);
    setEnviando(false);
    if (!resultado.ok) {
      mostrarErro(resultado.erro);
      return;
    }
    elemento.reset();
    incluir(resultado.dados);
    aoEntrar(resultado.dados);
  }

  return (
    <section className="cartao" aria-labelledby="titulo-codigo">
      <h2 id="titulo-codigo">{titulo}</h2>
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
          nome="codigo"
          rotulo="Código da barbearia"
          type="text"
          ajuda="Peça o código à barbearia."
          erro={erroCampo}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
        />
        <button type="submit" className="botao" aria-disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar na barbearia'}
        </button>
      </form>
    </section>
  );
}
