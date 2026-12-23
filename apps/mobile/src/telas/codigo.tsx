import { useRouter } from 'expo-router';
import { Botao } from '../componentes/botao';
import { FormularioCodigo } from '../componentes/formulario-codigo';
import { Tela } from '../componentes/tela';

export function TelaCodigo() {
  const roteador = useRouter();
  return (
    <Tela titulo="Entrar em outra barbearia">
      <FormularioCodigo aoEntrar={() => roteador.dismissTo('/')} />
      <Botao rotulo="Voltar" variante="secundario" aoTocar={() => roteador.back()} />
    </Tela>
  );
}
