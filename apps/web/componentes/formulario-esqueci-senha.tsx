'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';

/** Resposta neutra: a tela diz o mesmo exista ou não a conta (a API responde igual, R1). */
const MENSAGEM_NEUTRA =
  'Se existir uma conta com esse e-mail, enviaremos um link para redefinir a senha. O link vale por 1 hora.';

export function FormularioEsqueciSenha() {
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [erroEmail, setErroEmail] = useState<string | undefined>(undefined);
  const [enviado, setEnviado] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const email = String(new FormData(evento.currentTarget).get('email') ?? '').trim();
    setErroGeral(null);
    if (email === '') {
      setErroEmail('Informe seu e-mail.');
      return;
    }
    setErroEmail(undefined);
    setEnviando(true);
    const resultado = await cliente.solicitarRedefinicaoSenha(email);
    setEnviando(false);
    if (resultado.ok) {
      setEnviado(true);
      return;
    }
    const { erro } = resultado;
    if (erro.tipo === 'validacao' && erro.erros.length > 0) {
      setErroEmail(erro.erros[0]?.mensagem);
      return;
    }
    setErroGeral(mensagemGeral(erro));
  }

  if (enviado) {
    return (
      <div className="cartao formulario">
        <p role="status" className="aviso">
          {MENSAGEM_NEUTRA}
        </p>
        <p className="rodape-form">
          <Link href="/entrar">Voltar para entrar</Link>
        </p>
      </div>
    );
  }

  return (
    <form method="post" className="cartao formulario" onSubmit={(e) => void enviar(e)} noValidate>
      <p>Informe o e-mail da conta. Enviaremos um link para definir uma nova senha.</p>
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      <CampoTexto
        nome="email"
        rotulo="E-mail"
        type="email"
        autoComplete="email"
        spellCheck={false}
        maxLength={254}
        erro={erroEmail}
        required
      />
      <button type="submit" className="botao" aria-disabled={enviando}>
        {enviando ? 'Enviando…' : 'Enviar link'}
      </button>
      <p className="rodape-form">
        <Link href="/entrar">Voltar para entrar</Link>
      </p>
    </form>
  );
}
