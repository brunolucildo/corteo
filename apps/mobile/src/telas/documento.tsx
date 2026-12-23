import { useRouter } from 'expo-router';
import { Botao } from '../componentes/botao';
import { Tela } from '../componentes/tela';
import { Texto } from '../componentes/texto';

/** Termos e privacidade, com o mesmo texto provisório da web. */
export function TelaDocumento({ titulo, versao }: { titulo: string; versao: string }) {
  const roteador = useRouter();
  return (
    <Tela titulo={titulo}>
      <Texto>
        {`Texto provisório. Este documento é um espaço reservado, sem validade jurídica, até a definição do texto final. Versão ${versao}.`}
      </Texto>
      <Texto>
        O Corteo é um projeto de portfólio. O conteúdo definitivo deste documento ainda será
        definido e versionado; ao mudar, será pedido um novo aceite.
      </Texto>
      <Botao rotulo="Voltar" variante="secundario" aoTocar={() => roteador.back()} />
    </Tela>
  );
}
