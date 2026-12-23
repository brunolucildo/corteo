import { useRouter } from 'expo-router';
import { Botao } from '../componentes/botao';
import { ListaBarbearias } from '../componentes/lista-barbearias';
import { Tela } from '../componentes/tela';
import { useBarbearia } from '../sessao/provedor-barbearia';

export function TelaBarbearias() {
  const roteador = useRouter();
  const { estado, escolher } = useBarbearia();

  return (
    <Tela titulo="Trocar de barbearia">
      {estado.tipo === 'pronto' ? (
        <ListaBarbearias
          vinculos={estado.vinculos}
          selecionadaId={estado.escolhidaId}
          aoEscolher={(id) => {
            escolher(id);
            roteador.dismissTo('/');
          }}
        />
      ) : null}
      <Botao rotulo="Entrar em outra barbearia" aoTocar={() => roteador.push('/codigo')} />
      <Botao rotulo="Voltar" variante="secundario" aoTocar={() => roteador.back()} />
    </Tela>
  );
}
