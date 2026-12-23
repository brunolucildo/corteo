'use client';

import type { ErroApi, Vinculo } from '@corteo/cliente-api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cliente } from '../sessao/cliente';
import { mensagemGeral } from '../sessao/mensagens';
import { CampoTexto } from './campo-texto';

interface Propriedades {
  barbearia: Vinculo;
  profissionalId: string;
  associadaInicial: boolean;
  aoProibir: () => Promise<void>;
}

type Foco = 'email' | 'remover' | 'confirmar';

/** Associação da conta de acesso. A API não devolve o e-mail: só se há conta ou não. */
export function ContaDoProfissional({
  barbearia,
  profissionalId,
  associadaInicial,
  aoProibir,
}: Propriedades) {
  const { barbeariaId, barbeariaNome } = barbearia;
  const [associada, setAssociada] = useState(associadaInicial);
  const [confirmando, setConfirmando] = useState(false);
  const [email, setEmail] = useState('');
  const [erroEmail, setErroEmail] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const secao = useRef<HTMLElement>(null);
  // Objeto novo a cada pedido: o foco é aplicado depois da renderização que mostra o alvo.
  const [foco, setFoco] = useState<{ alvo: Foco } | null>(null);

  useEffect(() => {
    if (foco) secao.current?.querySelector<HTMLElement>(`[data-foco="${foco.alvo}"]`)?.focus();
  }, [foco]);

  function limparMensagens() {
    setErroEmail(null);
    setErroGeral(null);
    setAviso(null);
  }

  async function falhar(erro: ErroApi) {
    if (erro.tipo === 'nao_autenticado') return;
    setErroGeral(
      erro.tipo === 'nao_encontrado' ? 'Esse profissional não existe mais.' : mensagemGeral(erro),
    );
    if (erro.tipo === 'proibido') await aoProibir();
  }

  async function associar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    limparMensagens();
    const informado = email.trim();
    if (informado === '') {
      setErroEmail('Informe o e-mail da conta.');
      setFoco({ alvo: 'email' });
      return;
    }
    setEnviando(true);
    const resultado = await cliente.associarContaAoProfissional(
      barbeariaId,
      profissionalId,
      informado,
    );
    setEnviando(false);
    if (resultado.ok) {
      setEmail('');
      setAssociada(true);
      setAviso('Conta associada.');
      setFoco({ alvo: 'remover' });
      return;
    }
    const { erro } = resultado;
    const doCampo =
      erro.tipo === 'validacao' || erro.tipo === 'conflito'
        ? erro.erros.find((e) => e.campo === 'email')
        : undefined;
    if (doCampo) {
      setErroEmail(doCampo.mensagem);
      setFoco({ alvo: 'email' });
    } else await falhar(erro);
  }

  function pedirConfirmacao(valor: boolean) {
    limparMensagens();
    setConfirmando(valor);
    setFoco({ alvo: valor ? 'confirmar' : 'remover' });
  }

  async function remover() {
    if (enviando) return;
    limparMensagens();
    setEnviando(true);
    const resultado = await cliente.removerContaDoProfissional(barbeariaId, profissionalId);
    setEnviando(false);
    if (resultado.ok) {
      setConfirmando(false);
      setAssociada(false);
      setAviso('Associação removida.');
      setFoco({ alvo: 'email' });
    } else await falhar(resultado.erro);
  }

  return (
    <section ref={secao} className="cartao secao-conta" aria-labelledby="titulo-conta">
      <h2 id="titulo-conta">Conta de acesso</h2>
      <p role="status">{aviso}</p>
      <div role="alert" className="alerta-erro" hidden={erroGeral === null}>
        {erroGeral}
      </div>
      {!associada ? (
        <form method="post" className="formulario" onSubmit={(e) => void associar(e)} noValidate>
          <CampoTexto
            nome="email"
            rotulo="E-mail da conta"
            type="email"
            autoComplete="off"
            spellCheck={false}
            ajuda="A pessoa precisa já ter cadastro. Ela passa a entrar como barbeiro nesta barbearia."
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            erro={erroEmail ?? undefined}
            data-foco="email"
            required
          />
          <button type="submit" className="botao" aria-disabled={enviando}>
            {enviando ? 'Associando…' : 'Associar conta'}
          </button>
        </form>
      ) : (
        <>
          <p>Há uma conta associada a este profissional.</p>
          {confirmando ? (
            <>
              <p id="aviso-remocao">
                Se a conta ainda for de barbeiro, a pessoa perde todo o acesso a {barbeariaNome}. O
                código da barbearia não devolve o acesso; é preciso associar de novo ou reativar em
                Acessos.
              </p>
              <div className="acoes">
                <button
                  type="button"
                  className="botao"
                  data-foco="confirmar"
                  aria-describedby="aviso-remocao"
                  aria-disabled={enviando}
                  onClick={() => void remover()}
                >
                  {enviando ? 'Removendo…' : 'Confirmar remoção'}
                </button>
                <button
                  type="button"
                  className="botao botao-secundario"
                  onClick={() => pedirConfirmacao(false)}
                >
                  Manter associação
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="botao botao-secundario"
              data-foco="remover"
              onClick={() => pedirConfirmacao(true)}
            >
              Remover associação
            </button>
          )}
        </>
      )}
    </section>
  );
}
