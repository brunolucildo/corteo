import { Botao } from '../componentes/botao';
import { BotaoSair } from '../componentes/botao-sair';
import { Tela } from '../componentes/tela';
import { Alerta, Texto } from '../componentes/texto';
import { useSessao } from '../sessao/provedor-sessao';

/** Enquanto não se sabe se há sessão (ou quando não dá para saber, sem rede). */
export function TelaAbertura() {
  const { estado, restaurar } = useSessao();
  return (
    <Tela titulo="Corteo">
      {estado === 'indisponivel' ? (
        <>
          <Alerta>Não foi possível falar com o servidor.</Alerta>
          <Botao rotulo="Tentar novamente" aoTocar={() => void restaurar()} />
          {/* Se o cofre não lê, repetir não resolve: sair é o caminho de volta ao login. */}
          <BotaoSair />
        </>
      ) : (
        <Texto>Abrindo sua sessão…</Texto>
      )}
    </Tela>
  );
}
