'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';

const MENSAGEM_TOKEN = 'Link inválido ou expirado.';

/**
 * O token vem no FRAGMENTO (`#token=...`), que não vai ao servidor nem ao `Referer`. É lido uma vez,
 * guardado só em memória (estado) e removido da barra de endereço com `history.replaceState`.
 * `lido` (ref) sobrevive ao segundo ciclo do efeito do StrictMode em dev, que já encontraria a URL limpa.
 */
export function FormularioRedefinirSenha() {
  const roteador = useRouter();
  const lido = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);
  const [token, setToken] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroSenha, setErroSenha] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [tokenRecusado, setTokenRecusado] = useState(false);

  useEffect(() => {
    function lerFragmento(): string | null {
      const parametros = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const encontrado = parametros.get('token');
      return encontrado !== null && encontrado !== '' ? encontrado : null;
    }
    // Só o fragmento mudou (segundo link do e-mail na mesma aba): lê o novo token e limpa a URL.
    function aoMudarFragmento() {
      const novo = lerFragmento();
      if (novo === null) return;
      setToken(novo);
      setTokenRecusado(false);
      setErroGeral(null);
      setErroSenha(undefined);
      window.history.replaceState(null, '', window.location.pathname);
    }
    window.addEventListener('hashchange', aoMudarFragmento);
    if (!lido.current) {
      lido.current = true;
      setToken(lerFragmento());
      setPronto(true);
      window.history.replaceState(null, '', window.location.pathname);
    }
    return () => window.removeEventListener('hashchange', aoMudarFragmento);
  }, []);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || token === null) return;
    const senha = String(new FormData(evento.currentTarget).get('senha') ?? '');
    setErroGeral(null);
    if (senha === '') {
      setErroSenha('Informe a nova senha.');
      formulario.current?.querySelector<HTMLElement>('[name="senha"]')?.focus();
      return;
    }
    setErroSenha(undefined);
    setEnviando(true);
    const resultado = await cliente.redefinirSenha(token, senha);
    if (resultado.ok) {
      setToken(null);
      roteador.replace('/entrar?motivo=senha-redefinida');
      return;
    }
    setEnviando(false);
    const { erro } = resultado;
    if (erro.tipo === 'validacao') {
      if (erro.erros.some((e) => e.campo === 'token')) {
        setToken(null);
        setTokenRecusado(true);
        return;
      }
      const daSenha = erro.erros.find((e) => e.campo === 'senha');
      if (daSenha) {
        setErroSenha(daSenha.mensagem);
        requestAnimationFrame(() =>
          formulario.current?.querySelector<HTMLElement>('[name="senha"]')?.focus(),
        );
        return;
      }
    }
    setErroGeral(mensagemGeral(erro));
  }

  if (!pronto) return <p role="status">Carregando…</p>;

  if (token === null) {
    return (
      <div className="cartao formulario">
        <div role="alert" className="alerta-erro">
          {tokenRecusado ? MENSAGEM_TOKEN : 'Link inválido ou incompleto.'}
        </div>
        <p className="rodape-form">
          <Link href="/esqueci-senha">Pedir novo link</Link>
        </p>
      </div>
    );
  }

  return (
    <form
      method="post"
      ref={formulario}
      className="cartao formulario"
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      <CampoTexto
        nome="senha"
        rotulo="Nova senha"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        ajuda="Mínimo de 8 caracteres, com letra maiúscula, número e símbolo."
        erro={erroSenha}
        required
      />
      <button type="submit" className="botao" aria-disabled={enviando}>
        {enviando ? 'Salvando…' : 'Definir nova senha'}
      </button>
    </form>
  );
}
