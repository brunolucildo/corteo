import { useRouter } from 'expo-router';
import { Botao } from '../../componentes/botao';
import { Alerta } from '../../componentes/texto';
import { ENVIO_ANTERIOR_INCERTO } from '../../agendamento/mensagens';
import { useAgendamento } from '../../agendamento/provedor-agendamento';

/** Recados do fluxo, no topo de cada passo de escolha. */
export function Recados() {
  const { escolhas } = useAgendamento();
  return (
    <>
      {escolhas.incertos.length > 0 ? <Alerta>{ENVIO_ANTERIOR_INCERTO}</Alerta> : null}
      {escolhas.aviso ? <Alerta>{escolhas.aviso}</Alerta> : null}
    </>
  );
}

export function BotaoVoltar() {
  const roteador = useRouter();
  return <Botao rotulo="Voltar" variante="secundario" aoTocar={() => roteador.back()} />;
}
