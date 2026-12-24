import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AoVivo } from '../componentes/ao-vivo';
import { Botao } from '../componentes/botao';
import { BotaoSair } from '../componentes/botao-sair';
import { FormularioCodigo } from '../componentes/formulario-codigo';
import { ListaBarbearias, ROTULO_PAPEL } from '../componentes/lista-barbearias';
import { Tela } from '../componentes/tela';
import { Alerta, Texto } from '../componentes/texto';
import { useBarbearia } from '../sessao/provedor-barbearia';
import { useSessao } from '../sessao/provedor-sessao';

/**
 * Confirma o acesso à barbearia ativa numa rota que exige `X-Barbearia` e é liberada aos três
 * papéis; o conteúdo da resposta não é usado.
 */
function useConfirmacaoDeAcesso(barbeariaId: string | undefined) {
  const { cliente } = useSessao();
  const { avisar, recarregar } = useBarbearia();
  const [falhou, setFalhou] = useState(false);
  // Só vale a resposta do último pedido: a barbearia pode ter mudado enquanto ele estava no ar.
  const pedido = useRef(0);

  const confirmar = useCallback(async () => {
    const meu = ++pedido.current;
    setFalhou(false);
    if (barbeariaId === undefined) return;
    const resultado = await cliente.listarServicos(barbeariaId, { tamanho: 1 });
    if (meu !== pedido.current || resultado.ok) return;
    if (resultado.erro.tipo === 'proibido') {
      avisar('Seu acesso a essa barbearia mudou.');
      await recarregar();
    } else if (resultado.erro.tipo !== 'nao_autenticado') setFalhou(true);
  }, [barbeariaId, cliente, avisar, recarregar]);

  useEffect(() => {
    void confirmar();
  }, [confirmar]);

  return { falhou, confirmar };
}

export function TelaInicio() {
  const roteador = useRouter();
  const { estado, selecionada, aviso, escolher, recarregar } = useBarbearia();
  const { falhou, confirmar } = useConfirmacaoDeAcesso(selecionada?.barbeariaId);

  const vazio = estado.tipo === 'pronto' && estado.vinculos.length === 0;
  const titulo = selecionada
    ? selecionada.barbeariaNome
    : vazio
      ? 'Informe o código da sua barbearia'
      : 'Suas barbearias';

  return (
    <Tela titulo={titulo}>
      {aviso ? <Alerta>{aviso}</Alerta> : null}
      {estado.tipo === 'carregando' ? <Texto>Carregando suas barbearias…</Texto> : null}
      {estado.tipo === 'erro' ? (
        <>
          <Alerta>Não foi possível carregar suas barbearias.</Alerta>
          <Botao rotulo="Tentar novamente" aoTocar={() => void recarregar()} />
        </>
      ) : null}
      {vazio ? <FormularioCodigo /> : null}
      {estado.tipo === 'pronto' && !vazio && !selecionada ? (
        <ListaBarbearias vinculos={estado.vinculos} selecionadaId={null} aoEscolher={escolher} />
      ) : null}
      {selecionada ? (
        <>
          <Texto>{`Seu papel: ${ROTULO_PAPEL[selecionada.papel]}`}</Texto>
          {/* `key`: trocar de barbearia recomeça o indicador. */}
          <AoVivo key={selecionada.barbeariaId} barbeariaId={selecionada.barbeariaId} />
          {selecionada.papel === 'administrador' ? (
            <Texto>Para administrar a barbearia, use a versão web do Corteo.</Texto>
          ) : null}
          {selecionada.papel === 'cliente' ? (
            <Botao rotulo="Agendar horário" aoTocar={() => roteador.push('/agendar')} />
          ) : null}
          {falhou ? (
            <>
              <Alerta>Não foi possível confirmar seu acesso.</Alerta>
              <Botao rotulo="Tentar novamente" aoTocar={() => void confirmar()} />
            </>
          ) : null}
          <Botao
            rotulo="Trocar de barbearia"
            variante="secundario"
            aoTocar={() => roteador.push('/barbearias')}
          />
        </>
      ) : null}
      <BotaoSair />
    </Tela>
  );
}
