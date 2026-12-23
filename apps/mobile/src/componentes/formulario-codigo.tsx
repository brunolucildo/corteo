import type { ErroApi, Vinculo } from '@corteo/cliente-api';
import { useState } from 'react';
import { mensagemDeErro } from '../sessao/mensagens';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { useSessao } from '../sessao/provedor-sessao';
import { Botao } from './botao';
import { Campo } from './campo';
import { useEnvioUnico } from './envio-unico';
import { Alerta, Texto } from './texto';

const CODIGO_AUSENTE = 'Informe o código da barbearia.';
const VINCULO_JA_EXISTE =
  'Esta conta já tem vínculo com esta barbearia. Se não consegue acessar, fale com o administrador.';

export function FormularioCodigo({ aoEntrar }: { aoEntrar?: (vinculo: Vinculo) => void }) {
  const { cliente } = useSessao();
  const { incluir, recarregar, avisar } = useBarbearia();
  const [codigo, setCodigo] = useState('');
  const [erroCampo, setErroCampo] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const umaVez = useEnvioUnico();

  function mostrarErro(erro: ErroApi) {
    if (erro.tipo === 'validacao') setErroCampo(CODIGO_AUSENTE);
    else if (erro.tipo === 'nao_encontrado') {
      // Mensagem única: não distingue código inexistente de barbearia inativa.
      setErroCampo('Barbearia não encontrada. Confira o código.');
    } else if (erro.tipo === 'conflito') {
      // O recado vai para o provedor: recarregar pode trocar a tela que mostra este formulário.
      avisar(VINCULO_JA_EXISTE);
      void recarregar();
    } else if (erro.tipo !== 'nao_autenticado') setErroGeral(mensagemDeErro(erro));
  }

  async function enviar() {
    setErroCampo(undefined);
    setErroGeral(null);
    avisar(null);
    const informado = codigo.trim();
    if (informado === '') {
      setErroCampo(CODIGO_AUSENTE);
      return;
    }
    setEnviando(true);
    const resultado = await cliente.entrarPorCodigo(informado);
    setEnviando(false);
    if (!resultado.ok) {
      mostrarErro(resultado.erro);
      return;
    }
    setCodigo('');
    incluir(resultado.dados);
    aoEntrar?.(resultado.dados);
  }

  return (
    <>
      <Texto>Peça o código à barbearia.</Texto>
      <Campo
        rotulo="Código da barbearia"
        value={codigo}
        onChangeText={setCodigo}
        erro={erroCampo}
        autoCapitalize="characters"
        autoComplete="off"
        onSubmitEditing={() => void umaVez(enviar)}
      />
      {erroGeral ? <Alerta>{erroGeral}</Alerta> : null}
      <Botao rotulo="Entrar na barbearia" aoTocar={() => void umaVez(enviar)} ocupado={enviando} />
    </>
  );
}
