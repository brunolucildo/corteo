'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';

const AVISOS: Record<string, string> = {
  cadastrada: 'Conta criada. Entre com seu e-mail e senha.',
  sessao: 'Sua sessão terminou. Entre novamente.',
  saiu: 'Você saiu da conta.',
  'senha-redefinida': 'Senha redefinida. Entre com a nova senha.',
};

export function FormularioEntrar() {
  const roteador = useRouter();
  const parametros = useSearchParams();
  const aviso = AVISOS[parametros.get('motivo') ?? ''];
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const dados = new FormData(evento.currentTarget);
    const email = String(dados.get('email') ?? '').trim();
    const senha = String(dados.get('senha') ?? '');
    if (email === '' || senha === '') {
      setErro('Informe o e-mail e a senha.');
      return;
    }
    setEnviando(true);
    setErro(null);
    const resultado = await cliente.entrar(email, senha);
    if (resultado.ok) {
      roteador.replace('/area');
      return;
    }
    // Erro neutro: não revela se o e-mail existe nem o que errou.
    setErro(mensagemGeral(resultado.erro));
    setEnviando(false);
  }

  return (
    <form method="post" className="cartao formulario" onSubmit={(e) => void enviar(e)} noValidate>
      {aviso && (
        <p role="status" className="aviso">
          {aviso}
        </p>
      )}
      <div role="alert" className="alerta-erro" hidden={erro === null}>
        {erro}
      </div>
      <CampoTexto
        nome="email"
        rotulo="E-mail"
        type="email"
        autoComplete="email"
        spellCheck={false}
        required
      />
      <CampoTexto
        nome="senha"
        rotulo="Senha"
        type="password"
        autoComplete="current-password"
        required
      />
      <button type="submit" className="botao" aria-disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
      <p className="rodape-form">
        <Link href="/esqueci-senha">Esqueci minha senha</Link>
      </p>
      <p className="rodape-form">
        Ainda não tem conta? <Link href="/cadastrar">Criar conta</Link>
      </p>
    </form>
  );
}
