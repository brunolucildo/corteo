import { VERSAO_PRIVACIDADE, VERSAO_TERMOS, type ErroApi } from '@corteo/cliente-api';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Aceite } from '../componentes/aceite';
import { Botao } from '../componentes/botao';
import { Campo } from '../componentes/campo';
import { useEnvioUnico } from '../componentes/envio-unico';
import { Tela } from '../componentes/tela';
import { Alerta } from '../componentes/texto';
import { mensagemDeErro } from '../sessao/mensagens';
import { useSessao } from '../sessao/provedor-sessao';

type Campos = 'nome' | 'email' | 'senha' | 'termos' | 'privacidade';
type Erros = Partial<Record<Campos | 'geral', string>>;

/** Campo da API → campo da tela (as versões dos documentos são as caixas de aceite). */
const CAMPOS_DA_TELA: Record<string, Campos> = {
  nome: 'nome',
  email: 'email',
  senha: 'senha',
  termosVersao: 'termos',
  privacidadeVersao: 'privacidade',
};

function errosDoServidor(erro: ErroApi): Erros {
  const erros: Erros = {};
  if (erro.tipo === 'validacao' || erro.tipo === 'conflito') {
    for (const { campo, mensagem } of erro.erros) {
      const destino = CAMPOS_DA_TELA[campo];
      if (destino) erros[destino] ??= mensagem;
    }
  }
  return Object.keys(erros).length > 0 ? erros : { geral: mensagemDeErro(erro) };
}

export function TelaCadastro() {
  const roteador = useRouter();
  const { cliente, entrar, avisarContaCriada } = useSessao();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [termos, setTermos] = useState(false);
  const [privacidade, setPrivacidade] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const umaVez = useEnvioUnico();

  async function enviar() {
    const locais: Erros = {};
    if (nome.trim() === '') locais.nome = 'Informe seu nome.';
    if (email.trim() === '') locais.email = 'Informe seu e-mail.';
    if (senha === '') locais.senha = 'Informe uma senha.';
    if (!termos) locais.termos = 'É preciso aceitar os termos de uso.';
    if (!privacidade) locais.privacidade = 'É preciso aceitar a política de privacidade.';
    setErros(locais);
    if (Object.keys(locais).length > 0) return;

    setEnviando(true);
    const resultado = await cliente.cadastrarConta({
      nome: nome.trim(),
      email: email.trim(),
      senha,
      termosVersao: VERSAO_TERMOS,
      privacidadeVersao: VERSAO_PRIVACIDADE,
    });
    if (!resultado.ok) {
      setErros(errosDoServidor(resultado.erro));
      setEnviando(false);
      return;
    }
    // Com sucesso a sessão abre e as rotas trocam; se o login falhar, a conta já existe.
    if (await entrar(email.trim(), senha)) {
      avisarContaCriada();
      roteador.dismissTo('/entrar');
    }
  }

  return (
    <Tela titulo="Criar conta">
      <Campo
        rotulo="Nome"
        value={nome}
        onChangeText={setNome}
        erro={erros.nome}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={120}
      />
      <Campo
        rotulo="E-mail"
        value={email}
        onChangeText={setEmail}
        erro={erros.email}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        maxLength={254}
      />
      <Campo
        rotulo="Senha"
        value={senha}
        onChangeText={setSenha}
        erro={erros.senha}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
      />
      <Aceite
        rotulo="Li e aceito os termos de uso"
        marcado={termos}
        aoAlternar={() => setTermos((v) => !v)}
        erro={erros.termos}
      />
      <Botao
        rotulo="Ler os termos de uso"
        variante="secundario"
        aoTocar={() => roteador.push('/termos')}
      />
      <Aceite
        rotulo="Li e aceito a política de privacidade"
        marcado={privacidade}
        aoAlternar={() => setPrivacidade((v) => !v)}
        erro={erros.privacidade}
      />
      <Botao
        rotulo="Ler a política de privacidade"
        variante="secundario"
        aoTocar={() => roteador.push('/privacidade')}
      />
      {erros.geral ? <Alerta>{erros.geral}</Alerta> : null}
      <Botao rotulo="Criar conta" aoTocar={() => void umaVez(enviar)} ocupado={enviando} />
      <Botao rotulo="Já tenho conta" variante="secundario" aoTocar={() => roteador.back()} />
    </Tela>
  );
}
