'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { VERSAO_PRIVACIDADE, VERSAO_TERMOS } from '../sessao/documentos';
import { CampoTexto } from './campo-texto';

type ErrosPorCampo = Partial<
  Record<'nome' | 'email' | 'senha' | 'termos' | 'privacidade' | 'geral', string>
>;

/** Campo da API → campo da tela (as versões dos documentos são as caixas de aceite). */
const CAMPOS_DA_TELA: Record<string, keyof ErrosPorCampo> = {
  nome: 'nome',
  email: 'email',
  senha: 'senha',
  termosVersao: 'termos',
  privacidadeVersao: 'privacidade',
};

const ORDEM_FOCO = ['nome', 'email', 'senha', 'termos', 'privacidade'] as const;

export function FormularioCadastro() {
  const roteador = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<ErrosPorCampo>({});

  function mostrarErros(novos: ErrosPorCampo) {
    setErros(novos);
    // Leva o foco ao primeiro campo com erro (o formulário é re-renderizado antes).
    const primeiro = ORDEM_FOCO.find((campo) => novos[campo]);
    if (primeiro) {
      requestAnimationFrame(() => {
        formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      });
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const dados = new FormData(evento.currentTarget);
    const nome = String(dados.get('nome') ?? '').trim();
    const email = String(dados.get('email') ?? '').trim();
    const senha = String(dados.get('senha') ?? '');
    const aceitouTermos = dados.get('termos') === 'on';
    const aceitouPrivacidade = dados.get('privacidade') === 'on';

    const locais: ErrosPorCampo = {};
    if (nome === '') locais.nome = 'Informe seu nome.';
    if (email === '') locais.email = 'Informe seu e-mail.';
    if (senha === '') locais.senha = 'Informe uma senha.';
    if (!aceitouTermos) locais.termos = 'É preciso aceitar os termos de uso para criar a conta.';
    if (!aceitouPrivacidade) {
      locais.privacidade = 'É preciso aceitar a política de privacidade para criar a conta.';
    }
    if (Object.keys(locais).length > 0) {
      mostrarErros(locais);
      return;
    }

    setEnviando(true);
    setErros({});
    const resultado = await cliente.cadastrarConta({
      nome,
      email,
      senha,
      termosVersao: VERSAO_TERMOS,
      privacidadeVersao: VERSAO_PRIVACIDADE,
    });
    if (resultado.ok) {
      roteador.replace('/entrar?motivo=cadastrada');
      return;
    }

    const { erro } = resultado;
    const doServidor: ErrosPorCampo = {};
    if (erro.tipo === 'validacao' || erro.tipo === 'conflito') {
      for (const { campo, mensagem } of erro.erros) {
        const destino = CAMPOS_DA_TELA[campo];
        if (destino && !doServidor[destino]) doServidor[destino] = mensagem;
      }
    }
    if (Object.keys(doServidor).length === 0) doServidor.geral = mensagemGeral(erro);
    mostrarErros(doServidor);
    setEnviando(false);
  }

  return (
    <form
      method="post"
      ref={formulario}
      className="cartao formulario"
      onSubmit={(e) => void enviar(e)}
      noValidate
    >
      <div role="alert" className="alerta-erro" hidden={!erros.geral}>
        {erros.geral}
      </div>
      <CampoTexto
        nome="nome"
        rotulo="Nome"
        type="text"
        autoComplete="name"
        maxLength={120}
        erro={erros.nome}
        required
      />
      <CampoTexto
        nome="email"
        rotulo="E-mail"
        type="email"
        autoComplete="email"
        spellCheck={false}
        maxLength={254}
        erro={erros.email}
        required
      />
      <CampoTexto
        nome="senha"
        rotulo="Senha"
        type="password"
        autoComplete="new-password"
        maxLength={128}
        ajuda="Mínimo de 8 caracteres, com letra maiúscula, número e símbolo."
        erro={erros.senha}
        required
      />
      <fieldset className="aceites">
        <legend>Aceites</legend>
        <div className="aceite">
          <input
            id="termos"
            name="termos"
            type="checkbox"
            aria-invalid={erros.termos ? true : undefined}
            aria-describedby={erros.termos ? 'termos-erro' : undefined}
          />
          <label htmlFor="termos">
            Li e aceito os{' '}
            <Link href="/termos" target="_blank" rel="noopener">
              termos de uso
            </Link>{' '}
            (versão provisória {VERSAO_TERMOS}).
          </label>
        </div>
        {erros.termos && (
          <p id="termos-erro" className="erro-campo">
            {erros.termos}
          </p>
        )}
        <div className="aceite">
          <input
            id="privacidade"
            name="privacidade"
            type="checkbox"
            aria-invalid={erros.privacidade ? true : undefined}
            aria-describedby={erros.privacidade ? 'privacidade-erro' : undefined}
          />
          <label htmlFor="privacidade">
            Li e aceito a{' '}
            <Link href="/privacidade" target="_blank" rel="noopener">
              política de privacidade
            </Link>{' '}
            (versão provisória {VERSAO_PRIVACIDADE}).
          </label>
        </div>
        {erros.privacidade && (
          <p id="privacidade-erro" className="erro-campo">
            {erros.privacidade}
          </p>
        )}
      </fieldset>
      <button type="submit" className="botao" aria-disabled={enviando}>
        {enviando ? 'Criando…' : 'Criar conta'}
      </button>
      <p className="rodape-form">
        Já tem conta? <Link href="/entrar">Entrar</Link>
      </p>
    </form>
  );
}
