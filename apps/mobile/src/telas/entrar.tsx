import type { ErroApi } from '@corteo/cliente-api';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Botao } from '../componentes/botao';
import { Campo } from '../componentes/campo';
import { useEnvioUnico } from '../componentes/envio-unico';
import { SaudeServidor } from '../componentes/saude-servidor';
import { Tela } from '../componentes/tela';
import { Alerta } from '../componentes/texto';
import { mensagemDeErro } from '../sessao/mensagens';
import { useSessao } from '../sessao/provedor-sessao';

const AVISOS = {
  expirada: 'Sua sessão terminou. Entre novamente.',
  saida_sem_servidor:
    'Você saiu deste aparelho, mas não foi possível encerrar a sessão no servidor.',
  saida_incompleta:
    'Não foi possível sair completamente: a sessão pode continuar guardada neste aparelho e ativa no servidor. Entre novamente e toque em Sair.',
  conta_criada: 'Conta criada. Entre com seu e-mail e senha.',
};

export function TelaEntrar() {
  const { entrar, aviso } = useSessao();
  const roteador = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<ErroApi | null>(null);
  const [faltando, setFaltando] = useState<{ email?: string; senha?: string }>({});
  const [enviando, setEnviando] = useState(false);
  const umaVez = useEnvioUnico();

  const erroDoCampo = (campo: 'email' | 'senha'): string | undefined =>
    faltando[campo] ??
    (erro?.tipo === 'validacao' ? erro.erros.find((e) => e.campo === campo)?.mensagem : undefined);

  async function enviar() {
    const vazios = {
      ...(email.trim() ? {} : { email: 'Informe o e-mail.' }),
      ...(senha ? {} : { senha: 'Informe a senha.' }),
    };
    setFaltando(vazios);
    setErro(null);
    if (Object.keys(vazios).length > 0) return;
    setEnviando(true);
    const falha = await entrar(email.trim(), senha);
    // Com sucesso a rota troca e esta tela é desmontada.
    if (falha) {
      setErro(falha);
      setEnviando(false);
    }
  }

  return (
    <Tela titulo="Entrar no Corteo">
      {aviso ? <Alerta>{AVISOS[aviso]}</Alerta> : null}
      <Campo
        rotulo="E-mail"
        value={email}
        onChangeText={setEmail}
        erro={erroDoCampo('email')}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <Campo
        rotulo="Senha"
        value={senha}
        onChangeText={setSenha}
        erro={erroDoCampo('senha')}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={() => void umaVez(enviar)}
      />
      {erro ? <Alerta>{mensagemDeErro(erro)}</Alerta> : null}
      <Botao rotulo="Entrar" aoTocar={() => void umaVez(enviar)} ocupado={enviando} />
      <Botao
        rotulo="Criar conta"
        variante="secundario"
        aoTocar={() => roteador.push('/cadastro')}
      />
      <SaudeServidor />
    </Tela>
  );
}
